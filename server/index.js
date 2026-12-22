import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {randomUUID} from "node:crypto";
import {PalPluss,parseWebhookPayload} from "@palpluss/sdk";
import {pool,initDb,listMatches} from "./db.js";
const app=express(),PORT=Number(process.env.PORT||4000),JWT_SECRET=process.env.JWT_SECRET,ADMIN_EMAIL=process.env.ADMIN_EMAIL?.trim().toLowerCase(),ADMIN_PASSWORD=process.env.ADMIN_PASSWORD,production=process.env.NODE_ENV==="production";
if(!JWT_SECRET||JWT_SECRET.length<32)throw new Error("JWT_SECRET must be at least 32 characters.");
if(!ADMIN_EMAIL||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<12)throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).");
if (process.env.PALPLUSS_BASE_URL?.trim()) {
  // The SDK appends endpoint paths such as /payments/stk to its base URL.
  // Keep the API version prefix even when Vercel stores only the host URL.
  const configuredBaseUrl = new URL(process.env.PALPLUSS_BASE_URL.trim());
  const basePath = configuredBaseUrl.pathname.replace(/\/+$/, "");
  if (!basePath) configuredBaseUrl.pathname = "/v1";
  else if (!/\/v1$/i.test(basePath)) configuredBaseUrl.pathname = `${basePath}/v1`;
  process.env.PALPLUSS_BASE_URL = configuredBaseUrl.toString().replace(/\/+$/, "");
}
let readinessPromise;

async function initializeApplication() {
  let lastError;
  // A short retry handles transient Neon/Vercel connection establishment failures.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await initDb();
      const existingAdmin = await pool.query(
        "SELECT id FROM admins WHERE email=$1",
        [ADMIN_EMAIL]
      );
      if (!existingAdmin.rowCount) {
        await pool.query(
          "INSERT INTO admins(email,password_hash) VALUES($1,$2) ON CONFLICT (email) DO NOTHING",
          [ADMIN_EMAIL, await bcrypt.hash(ADMIN_PASSWORD, 12)]
        );
      }
      return;
    } catch (error) {
      lastError = error;
      console.error("WinningHub database initialization attempt failed:", {
        attempt,
        code: error.code || "UNKNOWN",
        message: error.message
      });
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }
  throw lastError;
}

function ensureReady() {
  if (!readinessPromise) {
    readinessPromise = initializeApplication().catch((error) => {
      // Clear the rejected promise so a later request can retry initialization.
      readinessPromise = undefined;
      throw error;
    });
  }
  return readinessPromise;
}
app.disable("x-powered-by");
app.use(express.json({ limit: "30kb" }));
app.use(cookieParser());
app.use(async (req, res, next) => {
  // Keep health checks available even while the database is recovering.
  if (req.path === "/api/health") return next();
  try {
    await ensureReady();
    next();
  } catch (error) {
    console.error("WinningHub startup is not ready:", {
      code: error.code || "UNKNOWN",
      message: error.message
    });
    res.status(503).json({
      error: "Service temporarily unavailable while the database connection is recovering. Please retry shortly."
    });
  }
});
app.use((_q,res,n)=>{res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");res.setHeader("X-Frame-Options","DENY");n();});
const cookie={httpOnly:true,secure:production,sameSite:"strict",path:"/",maxAge:8*60*60*1000};
function auth(req,res,next){try{if(!req.cookies.wh_admin)return res.status(401).json({error:"Please sign in."});req.admin=jwt.verify(req.cookies.wh_admin,JWT_SECRET);next();}catch{res.clearCookie("wh_admin",cookie);return res.status(401).json({error:"Session expired. Sign in again."});}}
const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],plans={Daily:280,Weekly:800,Monthly:2000};
function cleanPhone(value){let p=String(value||"").trim().replace(/[\s()+-]/g,"");if(p.startsWith("0"))p="254"+p.slice(1);if((p.startsWith("7")||p.startsWith("1"))&&p.length===9)p="254"+p;if(!/^254[17]\d{8}$/.test(p))throw Error("Enter a valid Kenyan M-Pesa number.");return p;}
function cleanMatch(b){const home_team=String(b.home_team||"").trim().slice(0,80),away_team=String(b.away_team||"").trim().slice(0,80),competition=String(b.competition||"").trim().slice(0,100),kickoff=String(b.kickoff||"").trim(),pick=String(b.pick||"").trim().slice(0,180),odds=String(b.odds||"").trim().slice(0,30),match_day=days.includes(b.match_day)?b.match_day:days[(new Date(kickoff).getDay()+6)%7],d=new Date(kickoff);if(!home_team||!away_team||!kickoff||Number.isNaN(d.getTime()))throw Error("Enter both teams and a valid kickoff time.");return{home_team,away_team,competition,kickoff:d.toISOString(),pick,odds,match_day,is_vip:Boolean(b.is_vip),is_published:b.is_published!==false&&b.is_published!==0};}
function cleanWin(b){const title=String(b.title||"").trim().slice(0,120),details=String(b.details||"").trim().slice(0,500),odds=String(b.odds||"").trim().slice(0,30),result=String(b.result||"Won").trim().slice(0,40),winning_date=String(b.winning_date||"").trim();if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(winning_date))throw Error("A title and valid result date are required.");return{title,details,odds,result,winning_date};}
app.get("/api/health",async(_q,res)=>{await pool.query("SELECT 1");res.json({status:"ok",app:"WinningHub",database:"connected",palplussConfigured:Boolean((process.env.PALPLUSS_API_KEY&&process.env.PALPLUSS_CHANNEL_ID)||(process.env.PALPLUSS_API_KEY_2&&process.env.PALPLUSS_CHANNEL_ID_2))});});
app.get("/api/matches",async(_q,res,n)=>{try{res.json({matches:await listMatches()});}catch(e){n(e);}});
app.get("/api/yesterday-winnings",async(_q,res,n)=>{try{const r=await pool.query("SELECT * FROM yesterday_winnings WHERE winning_date=((NOW() AT TIME ZONE 'Africa/Nairobi')::date-1) ORDER BY created_at DESC");res.json({winnings:r.rows});}catch(e){n(e);}});
app.post("/api/admin/login",async(req,res,n)=>{try{const email=String(req.body.email||"").trim().toLowerCase(),pw=String(req.body.password||""),r=await pool.query("SELECT * FROM admins WHERE email=$1",[email]),a=r.rows[0];if(!a||!(await bcrypt.compare(pw,a.password_hash)))return res.status(401).json({error:"Email or password is incorrect."});res.cookie("wh_admin",jwt.sign({id:a.id,email:a.email},JWT_SECRET,{expiresIn:"8h"}),cookie);res.json({email:a.email});}catch(e){n(e);}});
app.post("/api/admin/logout",(_q,res)=>{res.clearCookie("wh_admin",cookie);res.json({ok:true});});
app.get("/api/admin/me",auth,(req,res)=>res.json({email:req.admin.email}));
app.get("/api/admin/matches",auth,async(_q,res,n)=>{try{res.json({matches:await listMatches({publishedOnly:false})});}catch(e){n(e);}});
app.post("/api/admin/matches",auth,async(req,res)=>{try{const m=cleanMatch(req.body),r=await pool.query("INSERT INTO matches(home_team,away_team,competition,kickoff,pick,odds,is_vip,is_published,match_day) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",[m.home_team,m.away_team,m.competition,m.kickoff,m.pick,m.odds,m.is_vip,m.is_published,m.match_day]);res.status(201).json({id:r.rows[0].id});}catch(e){res.status(400).json({error:e.message});}});
app.put("/api/admin/matches/:id",auth,async(req,res)=>{try{const m=cleanMatch(req.body),r=await pool.query("UPDATE matches SET home_team=$1,away_team=$2,competition=$3,kickoff=$4,pick=$5,odds=$6,is_vip=$7,is_published=$8,match_day=$9,updated_at=NOW() WHERE id=$10",[m.home_team,m.away_team,m.competition,m.kickoff,m.pick,m.odds,m.is_vip,m.is_published,m.match_day,req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Match not found."});res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
app.delete("/api/admin/matches/:id",auth,async(req,res)=>{try{const r=await pool.query("DELETE FROM matches WHERE id=$1",[req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Match not found."});res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
app.get("/api/admin/winnings",auth,async(_q,res,n)=>{try{const r=await pool.query("SELECT * FROM yesterday_winnings ORDER BY winning_date DESC,created_at DESC LIMIT 100");res.json({winnings:r.rows});}catch(e){n(e);}});
app.post("/api/admin/winnings",auth,async(req,res)=>{try{const w=cleanWin(req.body),r=await pool.query("INSERT INTO yesterday_winnings(title,details,odds,result,winning_date) VALUES($1,$2,$3,$4,$5) RETURNING id",[w.title,w.details,w.odds,w.result,w.winning_date]);res.status(201).json({id:r.rows[0].id});}catch(e){res.status(400).json({error:e.message});}});
app.delete("/api/admin/winnings/:id",auth,async(req,res)=>{try{const r=await pool.query("DELETE FROM yesterday_winnings WHERE id=$1",[req.params.id]);if(!r.rowCount)return res.status(404).json({error:"Record not found."});res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}});
app.get("/api/admin/payments",auth,async(_q,res,n)=>{try{const r=await pool.query("SELECT reference,plan,amount,phone,CASE WHEN UPPER(status) IN ('PENDING','PROCESSING','INITIATING') THEN 'Pending' WHEN UPPER(status)='SUCCESS' THEN 'Successful' ELSE 'Failed' END AS status,mpesa_receipt,created_at FROM vip_payments WHERE account_number=1 ORDER BY created_at DESC LIMIT 100");res.json({payments:r.rows});}catch(e){n(e);}});
app.delete("/api/admin/payments/:reference",auth,async(req,res,n)=>{try{const r=await pool.query("DELETE FROM vip_payments WHERE reference=$1 AND account_number=1",[req.params.reference]);if(!r.rowCount)return res.status(404).json({error:"Payment record not found."});res.json({ok:true});}catch(e){n(e);}});
app.delete("/api/admin/payments",auth,async(_q,res,n)=>{try{const r=await pool.query("DELETE FROM vip_payments WHERE account_number=1");res.json({ok:true,deleted:r.rowCount});}catch(e){n(e);}});
app.get("/api/payments/status/:reference",async(req,res,n)=>{try{const r=await pool.query("SELECT reference,plan,amount,status,mpesa_receipt FROM vip_payments WHERE reference=$1",[req.params.reference]);if(!r.rowCount)return res.status(404).json({error:"Payment not found."});res.json({payment:r.rows[0]});}catch(e){n(e);}});
async function nextPrimaryPaymentAccount(){const r=await pool.query("WITH current AS (SELECT next_account FROM vip_payment_router WHERE id=1 FOR UPDATE) UPDATE vip_payment_router router SET next_account=CASE current.next_account WHEN 1 THEN 2 ELSE 1 END FROM current WHERE router.id=1 RETURNING current.next_account AS selected_account");if(!r.rowCount)throw Error("Payment router is not initialized.");return Number(r.rows[0].selected_account);}
function paymentAccountConfig(account){return account===1?{apiKey:process.env.PALPLUSS_API_KEY,channelId:process.env.PALPLUSS_CHANNEL_ID}:{apiKey:process.env.PALPLUSS_API_KEY_2,channelId:process.env.PALPLUSS_CHANNEL_ID_2};}
function configuredPaymentAccounts(){return [1,2].filter(account=>{const c=paymentAccountConfig(account);return Boolean(c.apiKey?.trim()&&c.channelId?.trim());});}
const PAYMENT_FAILURE_MESSAGE="M-Pesa STK push failed. Try again in about 5 minutes.";
app.post("/api/payments/palpluss/stk-push",async(req,res)=>{let reference;try{const plan=String(req.body?.plan||""),amount=plans[plan],phone=cleanPhone(req.body?.phone);if(!amount)return res.status(400).json({error:"Select a valid VIP plan."});const availableAccounts=configuredPaymentAccounts();if(!availableAccounts.length)return res.status(503).json({status:"FAILED",error:PAYMENT_FAILURE_MESSAGE});reference="WH-"+randomUUID().replace(/-/g,"").slice(0,20).toUpperCase();const primaryAccount=availableAccounts.length===1?availableAccounts[0]:await nextPrimaryPaymentAccount(),fallbackAccount=primaryAccount===1?2:1,attemptOrder=[primaryAccount,...(availableAccounts.includes(fallbackAccount)?[fallbackAccount]:[])];await pool.query("INSERT INTO vip_payments(reference,plan,amount,phone,status,account_number) VALUES($1,$2,$3,$4,'INITIATING',NULL)",[reference,plan,amount,phone]);const failures=[];for(const account of attemptOrder){const config=paymentAccountConfig(account);let client;try{client=new PalPluss({apiKey:config.apiKey});const stk=await client.stkPush({amount,phone,accountReference:reference,transactionDesc:"WinningHub "+plan+" VIP access",channelId:config.channelId,callbackUrl:process.env.PALPLUSS_CALLBACK_URL||undefined});if(!stk?.transactionId)throw Error("Provider did not return a transaction ID.");await pool.query("UPDATE vip_payments SET status='PENDING',account_number=$1,provider_transaction_id=$2,updated_at=NOW() WHERE reference=$3",[account,stk.transactionId,reference]);return res.status(202).json({status:"PENDING",reference,plan,amount,message:"STK prompt requested. Check your phone and enter your M-Pesa PIN to complete payment."});}catch(error){failures.push("Account "+account+": "+String(error.message||error).slice(0,220));}finally{try{client?.close?.();}catch{}}}await pool.query("UPDATE vip_payments SET status='FAILED',provider_result=$1,updated_at=NOW() WHERE reference=$2",[failures.join(" | ").slice(0,500),reference]);return res.status(502).json({status:"FAILED",error:PAYMENT_FAILURE_MESSAGE});}catch(e){if(reference)await pool.query("UPDATE vip_payments SET status='FAILED',provider_result=$1,updated_at=NOW() WHERE reference=$2",[String(e.message||e).slice(0,500),reference]).catch(()=>{});console.error("PalPluss STK initiation failed:",e);return res.status(502).json({status:"FAILED",error:PAYMENT_FAILURE_MESSAGE});}});
app.post("/api/webhooks/palpluss",async(req,res)=>{let payload;try{payload=parseWebhookPayload(req.body);}catch(e){return res.status(400).json({error:"Invalid PalPluss webhook payload."});}const tx=payload.transaction;try{if(payload.event!=="transaction.updated"||!["transaction.success","transaction.failed","transaction.cancelled","transaction.expired","transaction.updated"].includes(payload.event_type)||tx.type!=="STK"||!tx.id)return res.status(400).json({error:"Unsupported PalPluss event."});const lookup=await pool.query("SELECT * FROM vip_payments WHERE reference=$1 OR provider_transaction_id=$2 LIMIT 1",[tx.external_reference||"",tx.id]);const payment=lookup.rows[0];if(!payment)return res.status(404).json({error:"Payment reference not found."});if(Number(tx.amount)!==Number(payment.amount)||tx.currency!=="KES")return res.status(400).json({error:"Payment amount or currency mismatch."});if(payment.provider_transaction_id&&payment.provider_transaction_id!==tx.id)return res.status(400).json({error:"Transaction ID mismatch."});const accountConfig=paymentAccountConfig(Number(payment.account_number));if(!accountConfig.apiKey)return res.status(503).json({error:"Payment verification is not configured."});const client=new PalPluss({apiKey:accountConfig.apiKey});let verified;try{verified=await client.getTransaction(tx.id);}finally{client.close?.();}const status=String(verified.status||"").toUpperCase();if(verified.transaction_id!==tx.id||verified.type!=="STK"||verified.currency!=="KES"||Number(verified.amount)!==Number(payment.amount)||verified.phone_number!==payment.phone||verified.external_reference!==payment.reference)return res.status(400).json({error:"Provider transaction verification mismatch."});if(!["PENDING","PROCESSING","SUCCESS","FAILED","CANCELLED","EXPIRED","REVERSED"].includes(status))return res.status(400).json({error:"Unrecognized provider status."});await pool.query("UPDATE vip_payments SET status=CASE WHEN status='SUCCESS' THEN status ELSE $1 END,mpesa_receipt=COALESCE($2,mpesa_receipt),provider_result=COALESCE($3,provider_result),updated_at=NOW() WHERE id=$4",[status,tx.mpesa_receipt||null,tx.result_desc||null,payment.id]);return res.json({received:true});}catch(e){console.error("PalPluss webhook verification failed:",e);return res.status(502).json({error:"Webhook verification failed; provider may retry."});}});
app.use((e,_q,res,_n)=>{console.error("WinningHub API error:",e);res.status(500).json({error:"A server error occurred. Please try again."});});
if(process.env.NODE_ENV!=="production"||process.env.RUN_LOCAL_SERVER==="true")app.listen(PORT,()=>console.log("WinningHub server listening on "+PORT));
export default app;
