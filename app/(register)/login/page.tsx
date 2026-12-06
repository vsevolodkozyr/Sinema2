import { LoginForm } from "@/features/auth";
import { Logo } from "@/components/layouts/Logo";
import Link from "next/link";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ booking?: string | string[]; next?:string }> }) {
  const { booking,next } = await searchParams;
  const accountPath = typeof next === "string" && /^\/account(?:\/tickets(?:\/[1-9]\d{0,9})?)?$/.test(next) ? next : undefined;
  const id = typeof booking === "string" && /^[1-9]\d{0,9}$/.test(booking) ? Number(booking) : 0;
  return (
    <>
      <div className=" flex justify-center flex-col items-center mb-6">
        <Logo className="mb-4" />
        <h6 className="text-[24px]">Welcome back</h6>
      </div>
      <LoginForm bookingId={id <= 0xffffffff ? id : undefined} accountPath={accountPath}/>
      <div className="typo-label-l flex gap-2">
        <p>Don’t have an account?</p>
        <Link className="text-primary-500" href="/signup">
          Sign Up
        </Link>
      </div>
    </>
  );
}
