import type { ReactNode } from "react";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./globals.css";

export const metadata = { title: "Structure Pack Maker" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
