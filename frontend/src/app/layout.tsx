import type { Metadata } from "next";
import { Inter, Poppins, DM_Sans, Barlow_Semi_Condensed } from "next/font/google";
import { AppProviders } from "../components/providers/auth-provider";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const poppins = Poppins({ 
  subsets: ["latin"], 
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-poppins" 
});
// Figma design system: DM Sans for UI text, Barlow Semi Condensed for page titles.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const barlow = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow",
});

export const metadata: Metadata = {
  title: "SNS Academy ERP | Smart School Management",
  description: "Simplifying communication between parents, teachers, and administration through innovation and design thinking.",
  icons: {
    icon: "/images/logo.png",
    apple: "/images/logo.png",
  }
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable} ${dmSans.variable} ${barlow.variable} h-full antialiased`} suppressHydrationWarning>
      <body className={`${dmSans.className} min-h-full`} suppressHydrationWarning>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
