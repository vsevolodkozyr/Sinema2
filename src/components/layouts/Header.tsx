"use client";

import Link from "next/link";
import { Avatar, AvatarFallback } from "../ui/avatar";
import { Button } from "../ui/button";
import { Logo } from "./Logo";
import { Container } from "./Container";
import { DoorOpen, Lock, LogOut, Menu, Search, User } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTrigger,
} from "../ui/drawer";
import { cn } from "@/lib/utils";

import { useAuth } from "@/features/auth/hooks/useAuth";
import { authClient } from "@/features/auth/api/auth-client";
import { useRouter } from "next/navigation";

const nav = [
  { name: "Movies", href: "/movies" },
  { name: "Showtimes", href: "/showtimes" },
];

export function Header() {
  const { user, isPending, error, refetch } = useAuth();

  return (
    <header className="w-full shrink-0 fixed pt-6 z-100">
      <Container>
        <div className="rounded-lg flex min-h-[55px] sm:min-h-[65px] items-stretch">
          <div className="rounded-[inherit] sm:grow-3 bg-black pl-[16px] pr-[16px] sm:pl-[85px] sm:pr-[32px] flex gap-[60px] items-center">
            <Logo className="sm:[&>*:last-child]:block [&>*:last-child]:hidden" />
            <div className="lg:block hidden">
              <ul className="flex gap-4">
                {user?.role === "admin" && <li><Button size="xl" variant="text" color="base" render={<Link href="/admin" />}>Admin</Button></li>}
                {nav.map(({ href, name }) => {
                  return (
                    <li key={href}>
                      <Button
                        className={"font-[400]"}
                        size={"xl"}
                        variant={"text"}
                        color={"base"}
                        render={<Link href={href} />}
                      >
                        {name}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
          <div className="flex min-w-0 rounded-[inherit] grow bg-black px-2 md:px-[24px] justify-end sm:justify-center items-center">
            <div className="flex min-w-0 items-center">
              <Button render={<Link href="/movies" />} aria-label="Search movies" size={"icon-xl-2"} variant={"text"} color={"base"}>
                <Search />
              </Button>
              <div className="px-[8px] sm:px-[32px] h-[26px] ">
                <div className="h-full w-px bg-neutral-400"></div>
              </div>
              <div className={cn("flex shrink min-w-0", user && "gap-3")}>
                {isPending && (
                  <div
                    aria-label="Loading session"
                    className="size-10 rounded-full bg-neutral-700 animate-pulse"
                  />
                )}

                {!isPending && error && (
                  <Button variant="text" color="base" onClick={() => refetch()}>
                    Retry
                  </Button>
                )}

                {!isPending && !error && (user ? <IsUser name={user.name} admin={user.role === "admin"} /> : <NoUser />)}
                <div className="lg:hidden">
                  <Drawer showSwipeHandle>
                    <DrawerTrigger
                      render={
                        <Button
                          className={" font-normal relative items-center -mt-2"}
                          variant={"text"}
                          color={"base"}
                          size={"icon-xl-2"}
                        >
                          <Menu />
                          <p className="absolute bottom-0 typo-button-xs">
                            Menu
                          </p>
                        </Button>
                      }
                    >
                      Open
                    </DrawerTrigger>
                    <DrawerContent className={"h-[75dvh]"}>
                      <DrawerHeader>
                        <Logo />
                      </DrawerHeader>
                      <div className="p-4">
                        {
                          <ul className="flex flex-col items-center gap-4">
                            {user?.role === "admin" && <li><Link href="/admin">Admin</Link></li>}
                            {nav.map(({ href, name }) => {
                              return (
                                <li key={href}>
                                  <Link href={href}>
                                    <Button
                                      className={"font-[400]"}
                                      size={"xl"}
                                      aria-hidden
                                      variant={"text"}
                                      color={"base"}
                                    >
                                      {name}
                                    </Button>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        }
                      </div>
                      <DrawerFooter>
                        <p className="typo-label-s text-neutral-200">
                          This made by Seva
                        </p>
                      </DrawerFooter>
                    </DrawerContent>
                  </Drawer>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </header>
  );
}

function NoUser() {
  return (
    <div>
      <div className="hidden lg:flex">
        <Button
          className={"font-normal"}
          iconLeft={Lock}
          variant={"text"}
          color={"base"}
          size={"xl"}
          render={<Link href={"/login"} />}
        >
          <p>Login</p>
        </Button>
        <Button
          className={"font-normal"}
          iconLeft={DoorOpen}
          variant={"text"}
          render={<Link href={"/signup"} />}
          size={"xl"}
        >
          <p>Sign Up</p>
        </Button>
      </div>
      <div className="lg:hidden flex gap-4">
        <Button
          className={" font-normal relative items-center -mt-2"}
          variant={"text"}
          color={"base"}
          size={"icon-xl-2"}
          render={<Link href={"/login"} />}
        >
          <User />
          <p className="absolute bottom-0 typo-button-xs">Login</p>
        </Button>
      </div>
    </div>
  );
}

function IsUser({ name, admin }: { name: string; admin:boolean }) {
  const router = useRouter();

  const handleLogout = async () => {
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          router.refresh();
        },
      },
    });
  };

  return (
    <div className="flex gap-4 items-center min-w-0 max-w-[200px] ml-2">
      <Link href={admin ? "/admin" : "/account"} prefetch={false} aria-label={admin ? "Open administration" : "Your account and tickets"} className="flex min-w-0 items-center gap-2">
      <Avatar className={"flex-none size-8 sm:size-10"}>
        <AvatarFallback>{name.trim().slice(0,1).toUpperCase() || <User/>}</AvatarFallback>
      </Avatar>
      <p className="truncate typo-button-l font-normal shrink min-w-0 hidden sm:block">
        {name}
      </p>
      </Link>

      <Button
        onClick={handleLogout}
        aria-label="Log out"
        variant={"text"}
        color={"base"}
        size={"icon-xl-2"}
      >
        <LogOut />
      </Button>
    </div>
  );
}
