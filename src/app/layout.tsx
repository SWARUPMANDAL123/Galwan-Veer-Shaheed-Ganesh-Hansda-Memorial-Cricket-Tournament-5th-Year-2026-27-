import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Boundary — Cricket, played together",
  description: "Follow local cricket tournaments, live scores, fixtures, and results.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
