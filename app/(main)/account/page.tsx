import Link from "next/link";
import { BookingList } from "@/features/booking/components/BookingList";
import { accountHistory } from "@/server/modules/booking/history";
import { handleError } from "@/server/errors/handleError";

export const dynamic = "force-dynamic";
export default async function AccountPage({searchParams}: {searchParams:Promise<{before?:string}>}) {
  const { before } = await searchParams;
  let account;
  try { account = await accountHistory(before); }
  catch (error) {
    const failure = handleError(error);
    return <><h1 className="font-manrope text-3xl font-bold">Your account</h1><p role="alert">{failure.message}</p>
      {failure.code === "UNAUTHENTICATED" ? <Link className="underline" href="/login?next=/account">Sign in to your account</Link> :
        <a className="underline" href="/account">Reload account</a>}</>;
  }
  return <><header className="grid gap-1 border-b border-neutral-700 pb-5">
    <h1 className="break-words font-manrope text-3xl font-bold">{account.profile.name}</h1>
    <p className="break-all text-neutral-300">{account.profile.username && "@" + account.profile.username + " · "}{account.profile.email}</p>
  </header><section className="grid gap-4">
    <h2 className="font-manrope text-2xl font-bold">Bookings and tickets</h2>
    <Link href="/account/tickets" className="w-fit text-primary-200 underline">View ticket history</Link>
    {account.items.length ? <BookingList items={account.items} customer/> :
      <p>{before ? "No older bookings." : "Your booking history is empty."} <Link href="/showtimes" className="underline">Find a screening</Link></p>}
    <nav className="flex flex-wrap gap-4">{before && <Link href="/account" className="underline">Latest bookings</Link>}
      {account.next && <Link href={`/account?before=${account.next}`} className="underline">Older bookings</Link>}</nav>
  </section></>;
}
