import type { Metadata, Viewport } from "next";
import {
  Bricolage_Grotesque,
  IBM_Plex_Mono,
  Instrument_Sans,
} from "next/font/google";
import "./globals.css";
import "./interface-fixes.css";
import "./secretary.css";
import "./recepcao.css";
import "./landing-vinkulo.css";
import "./mobile-quick-actions.css";
import "./ministry-desktop.css";
import "./owner-workspace.css";
import "./owner-console.css"; // Isolated owner console design.
import "./feed-worship.css";
import "./community-surfaces.css";
import "./access.css";
import "./commerce.css";
import "./owner-reset.css";
import "./experience-refinements.css";
import "./workspace-layout.css";
import "./workspace-density.css";
import "./private-chat.css";
import SmartScrollHeader from "./components/SmartScrollHeader";
import MobileAppInstall from "./components/MobileAppInstall";
import GlobalFeedbackLauncher from "./components/GlobalFeedbackLauncher";
import SystemExperienceController from "./components/SystemExperienceController";
import NativeNotificationSync from "./components/NativeNotificationSync";
import NavigationCopyKeeper from "./components/NavigationCopyKeeper";
import GoogleNativeAuth from "./components/GoogleNativeAuth";
import { TransientFeedbackViewport } from "./components/TransientFeedback";
import MediaConnectionFeedback from "./components/MediaConnectionFeedback";
import { MOTION_BOOTSTRAP_SCRIPT } from "./lib/motion-preference";
import { THEME_BOOTSTRAP_SCRIPT } from "./lib/theme-preference";
import { VINKULO_LOGO } from "./lib/brand-identity";
import { LOGO_LOADING_BOOTSTRAP } from "./lib/logo-loading-state";
import PlatformLoadingTransition from "./components/PlatformLoadingTransition";
import "./logo-transition.css";
import "./brand-feedback.css";
import "./account-menu.css";
import "./mobile-workspaces.css";
import "./internal-motion.css";

const instrumentSans = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin"],
});

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "VÍNKULO | Gestão para igrejas e comunidades",
  description:
    "Plataforma de gestão, comunicação e organização para igrejas, comunidades e ministérios.",
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: [{ url: "/icons/vinkulo-favicon-32-v3.png", sizes: "32x32", type: "image/png" }, { url: "/icons/vinkulo-192-v3.png", sizes: "192x192", type: "image/png" }],
    shortcut: "/icons/vinkulo-192-v3.png",
    apple: { url: "/icons/vinkulo-apple-180-v3.png", sizes: "180x180", type: "image/png" },
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Vínkulo",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F5FB" },
    { media: "(prefers-color-scheme: dark)", color: "#181022" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOGO_LOADING_BOOTSTRAP }} />
        <link rel="preload" as="image" href={VINKULO_LOGO} />
        <noscript><style>{`.platform-loading-transition{display:none!important}`}</style></noscript>
        <script dangerouslySetInnerHTML={{ __html: "setTimeout(function(){if(!document.documentElement.dataset.logoController)document.documentElement.dataset.logoUnavailable='true'},25000)" }} />
        <meta name="google-site-verification" content="u8fLno7h4JnKtsGZ8_9SKZfMKNjfU5ikqf_CRcnU230" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              THEME_BOOTSTRAP_SCRIPT + MOTION_BOOTSTRAP_SCRIPT + "try{const r=document.documentElement;const z=Number(localStorage.getItem('vinkulo:font-scale'));if(Number.isFinite(z)&&z>=.85&&z<=1.25){r.style.zoom=String(z);r.style.setProperty('--vinkulo-ui-scale',String(z));r.style.setProperty('--vinkulo-ui-scale-inverse',String(1/z));r.dataset.vinkuloScale=z>1?'ampliado':z<1?'reduzido':'normal'}const g=Number(localStorage.getItem('vinkulo:glass-opacity'));if(Number.isFinite(g)&&g>=55&&g<=88)r.style.setProperty('--vinkulo-glass-alpha',String(g/100));if(localStorage.getItem('vinkulo:data-saver')==='true')r.dataset.dataSaver='true'}catch{}",
          }}
        />
      </head>
      <body
        className={`${instrumentSans.variable} ${bricolageGrotesque.variable} ${ibmPlexMono.variable} antialiased`}
      >
        <a className="skip-to-content" href="#main-content">Pular para o conteúdo principal</a>
        <SmartScrollHeader />
        <div id="main-content" tabIndex={-1}>{children}</div>
        <PlatformLoadingTransition />
        <SystemExperienceController />
        <NativeNotificationSync />
        <NavigationCopyKeeper />
        <GoogleNativeAuth />
        <TransientFeedbackViewport />
        <MediaConnectionFeedback />
        <GlobalFeedbackLauncher />
        <MobileAppInstall />
      </body>
    </html>
  );
}


