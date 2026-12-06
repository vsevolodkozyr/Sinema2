import { Container } from "@/components/layouts/Container";

export default function AccountLayout({children}: {children:React.ReactNode}) {
  return <Container className="pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    <div className="mx-auto grid max-w-3xl gap-6">{children}</div>
  </Container>;
}
