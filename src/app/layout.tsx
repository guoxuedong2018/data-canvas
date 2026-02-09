import type { Metadata } from "next";
import "./globals.css";
import ClientBody from "./ClientBody";
import Script from "next/script";
import { NotificationContainer } from "@/components/ui/notification";
import { GlobalLoadingOverlay } from "@/components/ui/GlobalLoadingOverlay";

// 使用系统字体，避免依赖 Google Fonts（国内网络不稳定）
// 原 Google Fonts: Geist, Geist_Mono

// 千机 Logo SVG - 与 QianjiLogo 组件保持一致
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="171" viewBox="0 0 192.12911987304688 170.8488006591797" fill="none">
<path d="M187.073 120.561L148.595 105.334L144.179 116.492L173.259 128L96.0646 158.547L18.8708 128L47.9837 116.479L43.5682 105.321L5.05633 120.561C-1.68544 123.229 -1.68544 132.771 5.05633 135.438L93.1209 170.288C94.0665 170.662 95.0477 170.849 96.0646 170.849C97.0815 170.849 98.0627 170.662 99.0083 170.288L187.073 135.438C193.815 132.771 193.815 123.229 187.073 120.561Z" fill-rule="evenodd" fill="#1A43FF"/>
<path d="M50.5216 81.4789L18.873 93.999L96.0646 124.545L173.257 93.9988L142.218 81.7188C139.928 80.8738 138.295 78.6716 138.295 76.0881C138.295 72.7744 140.981 70.0881 144.295 70.0881C145.123 70.0881 145.912 70.2558 146.629 70.5591L187.072 86.5593C193.814 89.2268 193.815 98.7691 187.073 101.437L99.0083 136.286C98.0628 136.66 97.0815 136.847 96.0646 136.847C95.0477 136.847 94.0664 136.66 93.1209 136.286L5.05706 101.437C-1.6851 98.7691 -1.68459 89.2266 5.05786 86.5593L46.1105 70.3191C46.8279 70.0158 47.6167 69.8481 48.4446 69.8481C51.7583 69.8481 54.4446 72.5344 54.4446 75.8481C54.4446 78.4317 52.8117 80.6339 50.5216 81.4789Z" fill-rule="evenodd" fill="#1A43FF"/>
<path d="M172.546 35.3315L98.5385 6.0582C97.7439 5.74389 96.9192 5.58673 96.0646 5.58673C95.2101 5.58673 94.3855 5.74389 93.5908 6.0582L19.5835 35.3315C13.9179 37.5724 13.9179 45.5875 19.5835 47.8285L93.5908 77.1017C94.3854 77.416 95.21 77.5732 96.0646 77.5732C96.9192 77.5732 97.7439 77.416 98.5385 77.1017L172.546 47.8285C178.211 45.5875 178.211 37.5724 172.546 35.3315ZM96.0646 15.9202L31.1929 41.58L96.0646 67.2397L160.937 41.58L96.0646 15.9202Z" fill-rule="evenodd" fill="#15D3C4"/>
<path d="M107.41 10.92C107.41 16.9509 102.518 21.84 96.4848 21.84C90.4511 21.84 85.5599 16.9509 85.5599 10.92C85.5599 4.88905 90.4511 0 96.4848 0C102.518 0 107.41 4.88905 107.41 10.92Z" fill="#15D3C4"/>
<path d="M107.41 73.08C107.41 79.1109 102.518 84 96.4848 84C90.4511 84 85.5599 79.1109 85.5599 73.08C85.5599 67.049 90.4511 62.16 96.4848 62.16C102.518 62.16 107.41 67.049 107.41 73.08Z" fill="#15D3C4"/>
<path d="M185.565 42C185.565 48.031 180.673 52.92 174.64 52.92C168.606 52.92 163.715 48.031 163.715 42C163.715 35.9691 168.606 31.08 174.64 31.08C180.673 31.08 185.565 35.9691 185.565 42Z" fill="#15D3C4"/>
<path d="M28.4144 42C28.4144 48.031 23.5231 52.92 17.4895 52.92C11.4558 52.92 6.56461 48.031 6.56461 42C6.56461 35.9691 11.4558 31.08 17.4895 31.08C23.5231 31.08 28.4144 35.9691 28.4144 42Z" fill="#15D3C4"/>
</svg>`;

// 转换为 Data URI 用于 favicon
const FAVICON_DATA_URI = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`;

export const metadata: Metadata = {
  title: "DataCanvas - AI驱动敏捷数据生产与分析平台",
  description: "面向数据团队，提供轻松交付、人机协作数据自动化生产交付平台。",
  icons: {
    icon: FAVICON_DATA_URI,
    shortcut: FAVICON_DATA_URI,
    apple: FAVICON_DATA_URI,
  },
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
