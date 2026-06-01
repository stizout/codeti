import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Triple-A Players | Baseball Reference",
  description:
    "Players whose first and last names contain exactly three letter A's",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
