import type { Metadata } from 'next';
import './globals.css';
import { GlobalLoadingOverlay } from '@/components/ui/GlobalLoadingOverlay';
import { NotificationContainer } from '@/components/ui/notification';
import { BRAND_DESCRIPTION, BRAND_TITLE } from '@/lib/brand';
import ClientBody from './ClientBody';

export const metadata: Metadata = {
  title: BRAND_TITLE,
  description: BRAND_DESCRIPTION,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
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
