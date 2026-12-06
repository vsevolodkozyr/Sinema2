import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import * as path from "node:path";
import QRCode from "qrcode";
import PDFDocument from "pdfkit";
import nodemailer from "nodemailer";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { load } from "./load-module.mjs";
import * as expiry from "../src/server/modules/booking/expiry.mjs";

const base = "src/server/modules/booking/";
const errors = load("src/server/errors/AppError.ts", {
  "@/shared/contracts/result": load("src/shared/contracts/result.ts"),
});
const deps = {
  "server-only": {}, "@/server/errors/AppError": errors,
  "@/shared/ticket-price": load("src/shared/ticket-price.ts"),
  "@/shared/screening-time": load("src/shared/screening-time.ts"),
};
const availability = load("src/server/modules/schedule/availability.ts", {"../booking/expiry.mjs":expiry});
const documents = load(base + "documents.ts", {
  ...deps, qrcode:{default:QRCode}, pdfkit:{default:PDFDocument}, "node:path":path,
});
const code = "ab".repeat(32);
const record = {
  id:9, bookingId:18, bookingStatus:"Paid", status:"Active", code,
  screeningStatus:"Scheduled", title:"Кіно", cinema:"Київ", hall:"Зал A",
  startsAt:new Date("2031-05-04T20:00:00Z"), endsAt:new Date("2031-05-04T22:00:00Z"),
  dbNow:new Date("2031-05-04T19:00:00Z"), issuedAt:new Date("2031-05-03T08:30:00Z"),
  timezone:"Europe/Kyiv", rowLabel:"Б", seat:4, category:"Дорослий", price:"10.10", fee:"0.20",
};
const denied = key => error => error.code === key;

// Model the screening lock as a queue. Every read after acquisition sees the latest ticket.
function fixture(role = "client", id = "3") {
  const saved = {...record};
  const calls = [];
  let queue = Promise.resolve();
  const auth = {
    requireSession:async () => {
      if (!role) throw new errors.AppError("UNAUTHENTICATED","Sign in");
      return {user:{role,id}};
    },
    requireAdmin:async () => {
      if (role !== "admin") throw new errors.AppError("FORBIDDEN","Administrator required");
    },
  };
  const transaction = async work => {
    const c = { async execute(sql) {
      calls.push(sql);
      assert.match(sql,/status='Active' AND UTC_TIMESTAMP\(3\)</);
      assert.equal(saved.status,"Active");
      saved.status = "Used";
      return [{affectedRows:1}];
    }};
    try { return await work(c); }
    finally { c.releaseLock?.(); }
  };
  const common = {
    requireId(v) { assert.ok(Number.isInteger(v) && v > 0); return v; },
    async lockIds(c,table,ids) {
      assert.equal(table,"showtime");
      assert.deepEqual(ids,[7]);
      const previous = queue;
      queue = new Promise(resolve => { c.releaseLock = resolve; });
      await previous;
      calls.push("screening locked");
    },
    async rows(_c,sql,args) {
      calls.push(sql);
      if (sql.startsWith("SELECT b.showtime_id")) return args[0] === code ? [{showtime_id:7,booking_id:18,ticket_id:9}] : [];
      if (sql.includes("FOR UPDATE")) return [{}];
      if (sql.includes("WHERE t.ticket_code=?")) return args[0] === code ? [saved] : [];
      if (sql.includes("WHERE t.ticket_id=?")) {
        assert.equal(sql.includes("AND b.user_id=?"),role !== "admin");
        return args[0] === 9 && (role === "admin" || args[1] === 3) ? [saved] : [];
      }
      assert.fail("Unrecognized ticket query");
    },
  };
  const modules = {...deps, "./expiry.mjs":expiry, "@/server/modules/auth":auth, "@/server/modules/schedule/common":common,
    "@/server/modules/schedule/availability":availability, "./validation":{ownerId:Number},
    "@/server/db/catalogue-transaction":{catalogueTransaction:transaction}};
  return {saved,calls,modules, ...load(base + "tickets.ts",modules)};
}

test("ticket read and PDF enforce session and ownership, including direct route calls", async () => {
  for (const [role,id,status] of [["","3",401],["client","4",404],["client","3",200],["admin","8",200]]) {
    const f = fixture(role,id);
    const route = load("app/api/tickets/[id]/pdf/route.ts",{
      "@/server/errors/handleError":{handleError:e => e.toResponse()},
      "@/server/modules/booking/tickets":f, "@/server/modules/booking/documents":documents,
    });
    const res = await route.GET(null,{params:Promise.resolve({id:"9"})});
    assert.equal(res.status,status);
    assert.match(res.headers.get("cache-control"),/private, no-store/);
    if (status === 200) {
      assert.equal(res.headers.get("content-type"),"application/pdf");
      assert.match(res.headers.get("content-disposition"),/attachment/);
    } else assert.doesNotMatch(await res.text(),new RegExp(code));
    if (!role) assert.equal(f.calls.length,0);
  }
});

test("a failed PDF request stays private and can be retried without modifying the ticket", async () => {
  const f = fixture();
  let attempts = 0;
  const route = load("app/api/tickets/[id]/pdf/route.ts",{
    "@/server/errors/handleError":{handleError:e => e.toResponse()},
    "@/server/modules/booking/tickets":f,
    "@/server/modules/booking/documents":{ticketPdf:async ticket => {
      if (++attempts === 1) throw new errors.AppError("SERVICE_UNAVAILABLE","Try downloading again.");
      return documents.ticketPdf(ticket);
    }},
  });
  const get = () => route.GET(null,{params:Promise.resolve({id:"9"})});
  const failure = await get();
  assert.equal(failure.status,503);
  assert.equal((await failure.json()).error.code,"SERVICE_UNAVAILABLE");
  assert.equal((await get()).status,200);
  assert.equal(f.saved.code,code);
  assert.equal(f.saved.status,"Active");
  assert.ok(f.calls.every(sql => sql.startsWith("SELECT")));
});

test("electronic QR and the image embedded in the PDF decode to the same stored code", async () => {
  const t = await fixture().viewTicket(9);
  const png = PNG.sync.read(await documents.ticketQr(t));
  assert.equal(jsQR(png.data,png.width,png.height).data,code);
  const pdf = (await documents.ticketPdf(t)).toString("latin1");
  assert.match(pdf,/^%PDF-/);
  const rgb = pdf.split(/\d+ 0 obj\r?\n/).find(obj => obj.includes("/Subtype /Image") && obj.includes("/ColorSpace /DeviceRGB"));
  assert.ok(rgb);
  const stream = /stream\r?\n/.exec(rgb);
  const start = stream.index + stream[0].length;
  const length = Number(/\/Length (\d+)/.exec(rgb)[1]);
  const pixels = inflateSync(Buffer.from(rgb.slice(start,start+length),"latin1"));
  const rgba = new Uint8ClampedArray(png.width * png.height * 4);
  for (let i=0; i<rgba.length/4; i++) {
    rgba.set(pixels.subarray(i*3,i*3+3),i*4);
    rgba[i*4+3]=255;
  }
  assert.equal(jsQR(rgba,png.width,png.height).data,code);
  assert.match(pdf,/\/FontFile2/); // Embedded Unicode font for the printed labels.
});

test("payment, ticket, screening and exact end-time boundaries control all admission documents", async () => {
  for (const change of [{status:"Reserved"}, {bookingStatus:"Pending"}, {bookingStatus:"Expired"},
    {bookingStatus:"Cancelled"}, {status:"Cancelled"}, {status:"Used"}, {issuedAt:null},
    {screeningStatus:"Completed"}, {screeningStatus:"Cancelled"}, {dbNow:record.endsAt}]) {
    const f = fixture("admin");
    Object.assign(f.saved,change);
    const t = await f.verifyTicket(code);
    assert.ok(t.reason);
    assert.equal(t.code,null);
    await assert.rejects(documents.ticketPdf(t),denied("INVALID_BOOKING_STATE"));
    await assert.rejects(f.admitTicket(code),denied("INVALID_BOOKING_STATE"));
    assert.ok(!f.calls.some(s => s.startsWith("UPDATE ticket")));
  }
});

test("staff lookup is read-only and concurrent confirmations produce one Used transition", async () => {
  const f = fixture("admin");
  assert.equal((await f.verifyTicket(code)).status,"Active");
  assert.equal(f.calls.length,1);
  const results = await Promise.allSettled([f.admitTicket(code),f.admitTicket(code)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length,1);
  assert.equal(results.find(r => r.status === "rejected").reason.code,"INVALID_BOOKING_STATE");
  const lock = f.calls.indexOf("screening locked");
  assert.match(f.calls[lock+1],/FROM booking .*FOR UPDATE/);
  assert.match(f.calls[lock+2],/FROM ticket .*FOR UPDATE/);
  assert.equal(f.calls.filter(s => s.startsWith("UPDATE ticket")).length,1);
  assert.equal(f.saved.code,code);
  assert.match((await f.verifyTicket(code)).reason,/already been used/);
  await assert.rejects(f.verifyTicket("ab%"),denied("VALIDATION_ERROR"));
  await assert.rejects(f.admitTicket("cd".repeat(32)),denied("NOT_FOUND"));
  const customer = fixture();
  await assert.rejects(customer.admitTicket(code),denied("FORBIDDEN"));
  await assert.rejects(customer.verifyTicket(code),denied("FORBIDDEN"));
  assert.equal(customer.calls.length,0);
});

test("history scopes by session and binds literal email and number searches, including the older-page cursor", async () => {
  const f = fixture("admin");
  const queries = [];
  const common = {...f.modules["@/server/modules/schedule/common"], rows:async (_c,sql,args) => {
    queries.push({sql,args}); return [];
  }};
  const history = load(base+"history.ts",{...f.modules, "./expiry.mjs":expiry, "./lifecycle":{},
    "@/server/modules/schedule/common":common, "@/server/modules/auth":{
      requireClient:async () => ({user:{id:"42",email:"owner@example.test",name:"Customer"}}),
      requireAdmin:async () => {},
    }});
  assert.equal((await history.accountHistory()).profile.email,"owner@example.test");
  assert.match(queries[0].sql,/WHERE b\.user_id=\?/);
  assert.match(queries[0].sql,/SUM\(t.price\+t.service_fee\)/);
  assert.deepEqual(queries[0].args,[42]);
  await history.searchBookings("sale%_!", "30");
  assert.match(queries[1].sql,/LIKE \? ESCAPE '!'.*b.booking_id<\?/);
  assert.deepEqual(queries[1].args,["%sale!%!_!!%",30]);
  await history.searchBookings("18");
  assert.deepEqual(queries[2].args,[18]);
  await assert.rejects(history.accountHistory("1;"),denied("VALIDATION_ERROR"));
  await history.ticketHistory("21");
  assert.match(queries[3].sql,/WHERE b\.user_id=\? AND t\.ticket_id<\?/);
  assert.deepEqual(queries[3].args,[42,21]);
});

test("confirmation preview uses a local transport and actual snapshots, invalid configuration fails closed", async () => {
  const previous = process.env.BOOKING_MAIL_MODE;
  const b = {id:18, status:"Paid", title:record.title, cinema:record.cinema, hall:record.hall,
    timezone:record.timezone, startsAt:record.startsAt.toISOString(), contactEmail:"owner@example.test",
    tickets:[{...record,row:"Б",number:4}]};
  const mail = load(base+"confirmation.ts",{...deps,nodemailer:{default:nodemailer}});
  try {
    process.env.BOOKING_MAIL_MODE = "preview";
    const preview = await mail.sendConfirmation(b);
    assert.equal(preview.state,"preview");
    assert.match(preview.text,/Booking #18 · Paid/);
    assert.match(preview.text,/Row Б, seat 4/);
    assert.match(preview.text,/Total \$10\.30/);
    assert.ok(!preview.text.includes(code));
    process.env.BOOKING_MAIL_MODE = "invalid";
    assert.equal((await mail.sendConfirmation(b)).state,"failed");
  } finally {
    if (previous === undefined) delete process.env.BOOKING_MAIL_MODE;
    else process.env.BOOKING_MAIL_MODE = previous;
  }
});

test("only an accepting SMTP transport reports acceptance, and transport failure is recoverable", async () => {
  const keys = ["BOOKING_MAIL_MODE","BOOKING_MAIL_FROM","BOOKING_SMTP_HOST","BOOKING_SMTP_PORT"];
  const previous = keys.map(k => process.env[k]);
  const b = {id:18, status:"Paid", title:record.title, cinema:record.cinema, hall:record.hall,
    timezone:record.timezone, startsAt:record.startsAt.toISOString(), contactEmail:"owner@example.test",
    tickets:[{...record,row:"Б",number:4}]};
  try {
    Object.assign(process.env,{BOOKING_MAIL_MODE:"smtp",BOOKING_MAIL_FROM:"tickets@example.test",
      BOOKING_SMTP_HOST:"example.invalid",BOOKING_SMTP_PORT:"587"});
    let attempts = 0;
    const mail = load(base+"confirmation.ts",{...deps,nodemailer:{default:{createTransport:options => {
      assert.equal(options.requireTLS,true);
      return {sendMail:async message => {
        assert.equal(message.to.address,b.contactEmail);
        if (++attempts === 1) throw Error("Offline test rejection");
        return {accepted:[message.to.address]};
      }};
    }}}});
    assert.equal((await mail.sendConfirmation(b)).state,"failed");
    assert.equal((await mail.sendConfirmation(b)).state,"accepted");
    assert.equal((await mail.sendConfirmation({...b,contactEmail:"a@example.test,b@example.test"})).state,"failed");
    assert.equal(attempts,2);
  } finally {
    keys.forEach((key,i) => {
      if (previous[i] === undefined) delete process.env[key];
      else process.env[key] = previous[i];
    });
  }
});
