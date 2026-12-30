import type { Metadata, Viewport } from "next";

import { AppProvider } from "@/components/app-provider";
import { AppShell } from "@/components/app-shell";
import { AuthProvider } from "@/components/auth-provider";
import { ServiceWorkerRegister } from "@/components/service-worker-register";

import "./globals.css";

export const metadata: Metadata = {
  title: "Real Fund Mobile",
  description: "基金持仓、净值与指数估值跟踪",
  applicationName: "Real Fund Mobile",
  appleWebApp: { capable: true, title: "Real Fund", statusBarStyle: "default" },
  manifest: "/manifest.webmanifest",
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-icon.png",
    shortcut: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light",
  themeColor: "#f4f6fa",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <div aria-hidden="true" className="pwa-status-background" />
        <AuthProvider>
          <AppProvider>
            <ServiceWorkerRegister />
            <AppShell>{children}</AppShell>
          </AppProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
