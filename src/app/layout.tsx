import type { Metadata } from "next";
import "./globals.css";
import ClientBody from "./ClientBody";
import Script from "next/script";
import { NotificationContainer } from "@/components/ui/notification";
import { GlobalLoadingOverlay } from "@/components/ui/GlobalLoadingOverlay";

// 使用系统字体，避免依赖 Google Fonts（国内网络不稳定）
// 原 Google Fonts: Geist, Geist_Mono

export const metadata: Metadata = {
  title: "数据敏捷交付工具",
  description: "面向夸克数据运营团队，提供轻松交付、人机协作数据自动化生产交付平台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <Script
          crossOrigin="anonymous"
          src="//unpkg.com/same-runtime/dist/index.global.js"
        />
      </head>
      <body suppressHydrationWarning className="antialiased">
        <ClientBody>
          {children}
          <NotificationContainer />
          <GlobalLoadingOverlay />
        </ClientBody>
      </body>
    </html>
  );
}
