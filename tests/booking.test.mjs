import test from "node:test";
import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./load-module.mjs";
import * as expiry from "../src/server/modules/booking/expiry.mjs";

const base = "src/server/modules/booking/";
const errors = load("src/server/errors/AppError.ts", { "@/shared/contracts/result": load("src/shared/contracts/result.ts") });
const deps = { "server-only": {}, "@/server/errors/AppError": errors, "node:crypto": crypto, "./expiry.mjs": expiry };
const movie = load("src/server/modules/movies/movie.validation.ts", deps);
const common = load("src/server/modules/schedule/common.ts", { ...deps, "@/server/modules/movies/movie.validation": movie });
const amounts = load("src/shared/ticket-price.ts");
const availability = load("src/server/modules/schedule/availability.ts", { "../booking/expiry.mjs": expiry });
const imports = { ...deps, "@/server/modules/schedule/common": common, "@/server/modules/schedule/availability": availability,
  "@/shared/ticket-price": amounts };
const validation = load(base + "validation.ts", imports);
const lifecycle = load(base + "lifecycle.ts", imports);
const start = new Date("2031-07-14T20:00:00Z");
const before = new Date("2031-07-14T19:00:00Z");
const selections = (...ids) => ids.map(seatId => ({ seatId, row: "A", number: seatId, typeId: 2,
  categoryId: 4, price: "10.10", fee: "0.20" }));
const input = (...ids) => ({ showtimeId: 8, movieId: 1, slotRevision: common.revision([2, 7, start.toISOString()]),
  selections: selections(...ids), contactEmail: "qa@example.test", afterBookingId: 0 });
const hasCode = code => e => e.code === code;

test("serial identity, distinct seats, categories, fixed-point amounts and email are validated before writes", () => {
  for (const id of ["1abc", "0", "01", "2147483648", {}, undefined]) assert.throws(() => validation.ownerId(id));
  assert.equal(validation.ownerId("2147483647"), 2147483647);
  for (const bad of [input(), input(1,1), { ...input(1), contactEmail: "bad" }, { ...input(1), afterBookingId: -1 },
    { ...input(1), selections: [null] }, { ...input(1), selections: [{ ...selections(1)[0], price: 0 }] },
    { ...input(1), selections: [{ ...selections(1)[0], categoryId: 0 }] }])
    assert.throws(() => validation.validateReservation(bad), hasCode("VALIDATION_ERROR"));
  assert.deepEqual(amounts.ticketTotals(selections(1,2,3)), { price: "30.30", fee: "0.60", total: "30.90" });
  assert.equal(amounts.ticketTotals([{price:"99999999.99", fee:"99999999.99"}]).total, "199999999.98");
});

// SQL/clock test double. Each transaction works on a private copy taken only
// after it obtains the simulated screening lock. No pool or live adapter is imported.
function fixture() {
  const state = { bookings: [], tickets: [], price: "10.10", fee: "0.20", active: true, offer: true,
    now: before, fail: "", failTicket: 0, commitLost: false, codeCollisions: 0, atPayment: null };
  let tail = Promise.resolve();
  const calls = [];
  const db = { async getConnection() {
    let finish;
    let data;
    const run = async (statement, args = []) => {
      const sql = statement.replace(/\s+/g, " ").trim();
      calls.push(sql);
      if (state.fail && sql.startsWith(state.fail)) throw new Error("Injected write failure");
      if (sql.startsWith("SET TRANSACTION")) return [[]];
      if (sql === "SELECT showtime_id FROM booking WHERE booking_id=? AND user_id=?") {
        return [state.bookings.filter(b => b.id === args[0] && b.owner === args[1]).map(() => ({ showtime_id:8 }))];
      }
      if (sql === "SELECT showtime_id FROM showtime WHERE showtime_id=? FOR UPDATE") {
        const previous = tail;
        tail = new Promise(resolve => { finish = resolve; });
        await previous;
        data = structuredClone({ bookings: state.bookings, tickets: state.tickets });
        return [[{showtime_id:8}]];
      }
      const { bookings, tickets } = data;
      const due = b => Math.min(+start, +b.createdAt + 600000) <= +state.now;
      if (sql.startsWith("SELECT b.booking_id FROM booking b JOIN showtime"))
        return [bookings.filter(b => b.status === "Pending" && due(b)).map(b => ({booking_id:b.id}))];
      if (sql.startsWith("UPDATE booking SET status='Expired'")) {
        bookings.filter(b => args[0].includes(b.id)).forEach(b => b.status = "Expired");
        return [{}];
      }
      if (sql.startsWith("SELECT booking_id id,status") && !sql.includes("showtime_id=? AND"))
        return [bookings.filter(b => b.owner === args[0]).reverse().slice(0,1)];
      if (sql.startsWith("SELECT booking_id id,status"))
        return [bookings.filter(b => b.owner === args[0] && (args.length === 3 ? b.id > args[2] : b.status === "Pending")).slice(0,1)];
      if (sql.startsWith("SELECT st.showtime_id id"))
        return [args[1] !== 1 ? [] : [{id:8, movieId:1, title:"Fixture", hallId:2, languageId:7, startsAt:start, openNow:state.active && start > state.now, status:"Scheduled"}]];
      if (sql.startsWith("SELECT p.seat_type_id"))
        return [state.offer ? [{typeId:2, categoryId:4, category:"Adult", price:state.price, fee:state.fee}] : []];
      if (sql.startsWith("SELECT s.seat_id id"))
        return [[1,2,3].map(id => ({
          id, rowLabel:"A", seatNumber:id, typeId:2, typeName:"Standard", active:1,
          sold:tickets.some(t => t.seat === id && ["Used","Active"].includes(t.status)),
          held:tickets.some(t => t.seat === id && t.status === "Reserved" && bookings.some(b => b.id === t.booking && b.status === "Pending" && !due(b))),
        }))];
      if (sql.startsWith("INSERT INTO booking")) {
        const id = bookings.length + 1;
        bookings.push({ id, owner:args[0], status:"Pending", contactEmail:args[2], createdAt:state.now });
        return [{insertId:id}];
      }
      if (sql.startsWith("INSERT INTO ticket")) {
        for (const [booking, seat, , price, fee] of args[0])
          tickets.push({id:tickets.length+1, booking, seat, price, fee, status:"Reserved", code:null, issuedAt:null});
        return [{affectedRows:args[0].length}];
      }
      if (sql.startsWith("SELECT booking_id FROM booking WHERE booking_id"))
        return [bookings.filter(b => b.id === args[0] && b.owner === args[1])];
      if (sql.startsWith("SELECT b.booking_id id,b.status"))
        return [bookings.filter(b => b.id === args[0] && b.owner === args[1]).map(b => ({...b, showtimeId:8, movieId:1,
          startsAt:start, deadline:new Date(Math.min(+start,+b.createdAt+600000)), serverNow:state.now}))];
      if (sql.startsWith("SELECT t.ticket_id id") || sql.startsWith("SELECT ticket_id,status FROM ticket"))
        return [tickets.filter(t => t.booking === args[0]).map(t => ({...t, ticket_id:t.id, rowLabel:"A", seatNumber:t.seat}))];
      if (sql.startsWith("SELECT (st.status=")) {
        assert.match(sql, /b\.booking_id<>own\.booking_id AND b\.showtime_id=st\.showtime_id/);
        const [id] = args;
        const seats = new Set(tickets.filter(t => t.booking === id).map(t => t.seat));
        const competingClaim = tickets.some(t => t.booking !== id && seats.has(t.seat) &&
          (["Active","Used"].includes(t.status) || (t.status === "Reserved" &&
            bookings.some(b => b.id === t.booking && b.status === "Pending" && !due(b)))));
        return [[{eligible:state.active && start > state.now, competingClaim}]];
      }
      if (sql.startsWith("UPDATE booking SET status='Paid'") || sql.startsWith("UPDATE booking b JOIN showtime")) {
        if (state.atPayment) state.now = state.atPayment;
        const b = bookings.find(b => b.id === args[0] && b.owner === args[1]);
        if (b.status !== "Pending" || due(b)) return [{affectedRows:0}];
        b.status = sql.includes("SET status='Paid'") ? "Paid" : "Cancelled";
        return [{affectedRows:1}];
      }
      if (sql.startsWith("UPDATE ticket SET status='Active'")) {
        const [code, id, ticket] = args;
        if (state.failTicket === ticket) throw Error("Injected issuance failure");
        assert.equal(bookings.find(b => b.id === id).status, "Paid", "booking must be paid before issuing");
        if (state.codeCollisions > 0) { state.codeCollisions--; throw Object.assign(Error(), { code:"ER_DUP_ENTRY" }); }
        const t = tickets.find(t => t.id === ticket);
        Object.assign(t, {status:"Active", code, issuedAt:state.now});
        return [{affectedRows:1}];
      }
      if (sql.startsWith("UPDATE ticket SET status='Cancelled'")) {
        const ids = Array.isArray(args[0]) ? args[0] : [args[0]];
        const affected = tickets.filter(t => ids.includes(t.booking) && t.status === "Reserved");
        affected.forEach(t => t.status = "Cancelled");
        return [{affectedRows:affected.length}];
      }
      throw Error("Unexpected statement in isolated fixture: " + sql);
    };
    return {
      execute:run, query:run,
      beginTransaction:async () => { data = structuredClone({ bookings:state.bookings, tickets:state.tickets }); },
      rollback:async () => calls.push("rollback"),
      commit:async () => {
        if (finish) Object.assign(state,data);
        if (state.commitLost) { state.commitLost = false; throw Error("Lost acknowledgement"); }
      },
      release:() => finish?.(),
    };
  }};
  const tx = load("src/server/db/catalogue-transaction.ts", {...deps, "./db":{db}});
  const real = { ...imports, "@/server/db/catalogue-transaction": tx };
  const maps = load(base + "availability.ts", real);
  const service = load(base + "booking.service.ts", { ...real, "./availability":maps, "./validation":validation, "./lifecycle":lifecycle });
  return {state, calls, ...maps, ...service};
}

test("checkout actions carry a public seat quote through reservation, payment and receipt reload", async () => {
  const f = fixture();
  let sends = 0;
  const actions = load("src/features/booking/actions.ts", {
    "@/server/errors/AppError":errors,
    "@/server/modules/booking/confirmation":{sendConfirmation:async () => {
      assert.equal(f.state.bookings[0].status,"Paid");
      sends++;
      return {state:"failed"};
    }},
    "next/cache":{revalidatePath:() => {}},
    "@/server/modules/auth":{requireClient:async () => ({user:{id:"3"}})},
    "@/server/errors/handleError":{handleError:e => e.toResponse()},
    "@/server/modules/booking/validation":validation,
    "@/server/modules/booking/availability":f,
    "@/server/modules/booking/booking.service":f,
  });
  const layout = await actions.refreshSeats(1,8);
  assert.equal(layout.ok,true);
  const seat = layout.data.seats.find(s => s.state === "Available");
  const offer = layout.data.offers.find(o => o.typeId === seat.typeId);
  const recovery = await actions.checkCheckout(8,null);
  assert.equal(recovery.ok,true);
  const held = await actions.reserveSeats({
    movieId:1, showtimeId:8, afterBookingId:recovery.data.latestId, slotRevision:layout.data.slotRevision,
    contactEmail:"qa@example.test", selections:[{seatId:seat.id,row:seat.row,number:seat.number,typeId:seat.typeId,
      categoryId:offer.categoryId,price:offer.price,fee:offer.fee}],
  });
  assert.equal(held.ok,true);
  const id = held.data.bookingId;
  assert.equal((await actions.checkBooking(id)).data.status,"Pending");
  assert.equal((await actions.refreshSeats(1,8)).data.seats[0].state,"Reserved");
  const purchase = await actions.payBooking(id);
  assert.equal(purchase.data.status,"Paid");
  assert.equal(purchase.confirmation.state,"failed");
  assert.equal((await actions.payBooking(id)).confirmation,undefined);
  assert.equal(sends,1);
  assert.equal((await actions.retryConfirmation(id)).data.state,"failed");
  assert.equal((await actions.retryConfirmation(id)).error.code,"RATE_LIMITED");
  assert.deepEqual((await actions.checkBooking(id)).data,purchase.data);
  assert.equal((await actions.refreshSeats(1,8)).data.seats[0].state,"Sold");
});

test("same seat and overlapping groups commit exactly one whole booking under the simulated screening lock", async () => {
  for (const [a,b] of [[[1],[1]], [[1,2],[2,3]]]) {
    const f = fixture();
    const [first,second] = await Promise.all([f.reserve(3,input(...a)), f.reserve(5,input(...b))]);
    assert.equal(first.ok,true);
    assert.equal(second.error.code,"SEAT_UNAVAILABLE");
    assert.equal(f.state.bookings.length,1);
    assert.deepEqual(f.state.tickets.map(t => t.seat),a);
    assert.ok(second.map.seats.every(s => !("owner" in s) && !("booking" in s)));
  }
});

test("wrong hall, missing offer, changed fee, forged amount and closed screening reject the whole basket", async () => {
  for (const reason of ["hall","missing","fee","price","screening","slot"]) {
    const f = fixture(), request = input(1,2);
    if (reason === "hall") request.selections[1].seatId = 99;
    if (reason === "missing") f.state.offer = false;
    if (reason === "fee") { f.state.fee = "0.30"; f.state.price = "10.00"; }
    if (reason === "price") request.selections[1].price = "0.00";
    if (reason === "screening") f.state.active = false;
    if (reason === "slot") request.slotRevision = "a".repeat(64);
    const result = await f.reserve(3,request);
    assert.equal(result.ok,false);
    assert.ok(result.map);
    assert.equal(f.state.bookings.length,0);
    assert.equal(f.state.tickets.length,0);
  }
});

test("a lost commit acknowledgement recovers by owner and cursor, and replay cannot create another hold", async () => {
  const f = fixture();
  f.state.commitLost = true;
  await assert.rejects(f.reserve(3,input(1)),hasCode("SERVICE_UNAVAILABLE"));
  const restored = await f.recoverCheckout(3,8,0);
  assert.equal(restored.booking.id,1);
  assert.equal((await f.recoverCheckout(5,8,0)).booking,null);
  await assert.rejects(f.reserve(3,input(2)),hasCode("CONFLICT"));
  await assert.rejects(f.ownedBooking(5,1,"pay"),hasCode("NOT_FOUND"));
  assert.equal(f.state.bookings.length,1);
});

test("relabelled, renumbered and retyped seats require review even when the offer is identical", async () => {
  for (const change of [{row:"C"}, {number:8}, {typeId:3}]) {
    const f = fixture();
    const request = input(1,2);
    Object.assign(request.selections[1], change);
    const result = await f.reserve(3,request);
    assert.equal(result.error.code,"CONFLICT");
    assert.equal(result.map.seats.length,3);
    assert.equal(f.state.bookings.length,0);
    assert.equal(f.state.tickets.length,0);
  }
});

test("payment refuses an existing competing claim and never reissues an incomplete paid receipt", async () => {
  const f = fixture();
  await f.reserve(3,input(1));
  await f.reserve(5,input(2));
  f.state.tickets[1].seat = 1; // inconsistent imported fixture
  await assert.rejects(f.ownedBooking(3,1,"pay"),hasCode("SEAT_UNAVAILABLE"));
  assert.ok(f.state.tickets.every(t => !t.code && t.status === "Reserved"));
  f.state.bookings[0].status = "Paid";
  await assert.rejects(f.ownedBooking(3,1,"read"),hasCode("INVALID_BOOKING_STATE"));
  await assert.rejects(f.ownedBooking(3,1,"pay"),hasCode("INVALID_BOOKING_STATE"));
});

test("payment uses snapshots and returns the same committed codes after retries, collision and lost reply", async () => {
  const f = fixture();
  await f.reserve(3,input(1,2));
  f.state.price = "51.25"; f.state.offer = false; f.state.codeCollisions = 1; f.state.commitLost = true;
  await assert.rejects(f.ownedBooking(3,1,"pay"),hasCode("SERVICE_UNAVAILABLE"));
  const result = await f.ownedBooking(3,1,"pay");
  assert.equal(result.data.status,"Paid");
  const codes = result.data.tickets.map(t => t.code);
  assert.equal(new Set(codes).size,2);
  for (const t of result.data.tickets) {
    assert.match(t.code,/^[0-9a-f]{64}$/); assert.equal(t.status,"Active");
    assert.equal(t.price,"10.10"); assert.equal(t.fee,"0.20"); assert.ok(t.issuedAt);
  }
  assert.deepEqual((await f.ownedBooking(3,1,"pay")).data.tickets.map(t => t.code),codes);
});

test("a refresh preserves the deadline; expiry at equality commits cleanup even when pay fails", async () => {
  for (const duringPayment of [false,true]) {
    const f = fixture();
    await f.reserve(3,input(1));
    const a = (await f.ownedBooking(3,1,"read")).data;
    f.state.now = new Date(+before+540000);
    const b = (await f.ownedBooking(3,1,"read")).data;
    assert.equal(a.deadline,b.deadline);
    f.state[duringPayment ? "atPayment" : "now"] = new Date(a.deadline);
    const result = await f.ownedBooking(3,1,"pay");
    assert.equal(result.error.code,"BOOKING_EXPIRED");
    assert.equal(f.state.bookings[0].status,"Expired");
    assert.equal(f.state.tickets[0].status,"Cancelled");
    assert.equal((await f.reserve(5,input(1))).ok,true);
  }
});

test("cancellation and payment have one terminal outcome in both lock orders", async () => {
  for (const first of ["pay","cancel"]) {
    const f = fixture();
    await f.reserve(3,input(1));
    const results = await Promise.allSettled([f.ownedBooking(3,1,first), f.ownedBooking(3,1,first === "pay" ? "cancel" : "pay")]);
    assert.equal(results[0].value.ok,true);
    assert.equal(results[1].reason.code,"INVALID_BOOKING_STATE");
    assert.equal(f.state.tickets[0].status,first === "pay" ? "Active" : "Cancelled");
  }
});

test("failed ticket insert or issuance rolls back earlier writes on the same connection", async () => {
  const f = fixture();
  f.state.fail = "INSERT INTO ticket";
  await assert.rejects(f.reserve(3,input(1)));
  assert.equal(f.state.bookings.length,0);
  f.state.fail = ""; await f.reserve(3,input(1,2));
  f.state.failTicket = 2;
  await assert.rejects(f.ownedBooking(3,1,"pay"));
  assert.equal(f.state.bookings[0].status,"Pending");
  assert.ok(f.state.tickets.every(t => t.status === "Reserved" && t.code === null));
});

test("deadlock and lock timeout roll back, release and surface a retryable conflict", async () => {
  for (const code of ["ER_LOCK_DEADLOCK","ER_LOCK_WAIT_TIMEOUT"]) {
    const calls = [];
    const c = { query:async()=>{}, beginTransaction:async()=>{}, rollback:async()=>calls.push("rollback"), release:()=>calls.push("release") };
    const tx = load("src/server/db/catalogue-transaction.ts", { ...deps, "./db":{db:{getConnection:async()=>c}} });
    await assert.rejects(tx.catalogueTransaction(async()=>{ throw Object.assign(Error(),{code}); },true),hasCode("CONFLICT"));
    assert.deepEqual(calls,["rollback","release"]);
  }
});

test("all private checkout actions require the customer guard before any repository access", async () => {
  const unexpected = () => assert.fail("Repository or cache reached by an unauthorized caller");
  for (const code of ["UNAUTHENTICATED", "FORBIDDEN"]) {
    const actions = load("src/features/booking/actions.ts", {
      "@/server/errors/AppError":errors,
      "@/server/modules/booking/confirmation":{sendConfirmation:unexpected},
      "next/cache":{revalidatePath:unexpected},
      "@/server/modules/auth":{requireClient:async () => { throw new errors.AppError(code,"Sign in as a client"); }},
      "@/server/errors/handleError":{handleError:e => e.toResponse()},
      "@/server/modules/booking/validation":validation,
      "@/server/modules/booking/availability":{publicSeatMap:unexpected},
      "@/server/modules/booking/booking.service":{reserve:unexpected, recoverCheckout:unexpected, ownedBooking:unexpected},
    });
    for (const result of await Promise.all([actions.reserveSeats(input(1)), actions.checkCheckout(8,0),
      actions.checkBooking(1), actions.payBooking(1), actions.cancelBooking(1), actions.retryConfirmation(1)])) {
      assert.equal(result.ok,false); assert.equal(result.error.code,code);
    }
  }
});

test("the receipt renders the server deadline, committed status and snapshot totals", async () => {
  const { ReservationCheckout } = load("src/features/booking/components/ReservationCheckout.tsx", {
    react:React, "react/jsx-runtime":jsxRuntime, "next/link":{default:({ href, children }) => React.createElement("a",{href},children)},
    "@/components/ui/button":{Button:"button"}, "@/shared/ticket-price":amounts,
    "@/shared/screening-time":load("src/shared/screening-time.ts"), "../actions":{},
  });
  const f = fixture();
  await f.reserve(3,input(1,2));
  const render = async operation => {
    const { data } = await f.ownedBooking(3,1,operation);
    return renderToStaticMarkup(React.createElement(ReservationCheckout,{initial:{...data,timezone:"UTC"}}));
  };
  const pending = await render("read");
  assert.match(pending,/10:00/); assert.match(pending,/Confirm simulated payment/);
  assert.doesNotMatch(pending,/Purchase confirmation/);
  const paid = await render("pay");
  assert.match(paid,/Purchase confirmation/); assert.match(paid,/20\.60/);
  assert.doesNotMatch(paid,/Confirm simulated payment/);
});

test("the public map exposes physical seat states and exact offers without private booking fields", async () => {
  const statements = [];
  const c = { async execute(sql) {
    statements.push(sql);
    if (sql.startsWith("SELECT st.showtime_id")) return [[{startsAt:start, openNow:1, hallId:2, languageId:7}]];
    if (sql.startsWith("SELECT p.seat_type_id")) return [[{categoryId:4,typeId:2,category:"Standard",price:"0.00",fee:"0.15"}]];
    return [[{}, {held:1}, {sold:1}, {active:0}, {typeId:3}].map((flags,i) => ({
      id:i+1,rowLabel:"B",seatNumber:i+1,typeId:2,typeName:"Standard",active:1, ...flags,
    }))];
  }};
  const maps = load(base + "availability.ts", { ...imports, "@/server/db/catalogue-transaction":{catalogueTransaction: work => work(c)} });
  const map = await maps.publicSeatMap(1,8);
  assert.deepEqual(map.seats.map(s => s.state),["Available","Reserved","Sold","Inactive","Unpriced"]);
  assert.deepEqual(Object.keys(map.seats[0]).sort(),["id","number","row","state","type","typeId"]);
  assert.equal(map.offers[0].price,"0.00");
  assert.match(statements[2],/b.created_at>UTC_TIMESTAMP\(3\)-INTERVAL 10 MINUTE/);
  assert.match(statements[2],/st.starts_at>UTC_TIMESTAMP\(3\)/);
});

test("the screening start caps the hold and concurrent payment retries return identical receipts", async () => {
  const f = fixture();
  f.state.now = new Date(+start - 120000);
  await f.reserve(3,input(1,2));
  assert.equal((await f.ownedBooking(3,1,"read")).data.deadline,start.toISOString());
  const [first,again] = await Promise.all([f.ownedBooking(3,1,"pay"), f.ownedBooking(3,1,"pay")]);
  assert.deepEqual(first.data.tickets,again.data.tickets);
  assert.equal(f.calls.filter(sql => sql.startsWith("UPDATE ticket SET status='Active'")).length,2);
});

