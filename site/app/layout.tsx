import type { ReactNode } from "react";

export const metadata = { title: "Structure Pack Maker" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
