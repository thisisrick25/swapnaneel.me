import { Metadata } from 'next'
import Script from 'next/script'
import './globals.css'
import { ThemeProvider } from './theme-provider'
import FloatingNav from '@/components/floatingNav'
import Footer from '@/components/footer'
import BackToTop from '@/components/backToTop'
import { ViewTransitions } from 'next-view-transitions'
import { Analytics } from '@vercel/analytics/react'
import { siteMetadata } from '@/utils/siteMetadata'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { dm_sans, space_grotesk, fira_code, jetbrains_mono, inter_blog } from '@/fonts'
import PersonSchema from '@/components/schema'

export const metadata: Metadata = {
  metadataBase: new URL(siteMetadata.siteUrl),
  title: {
    template: `%s | ${siteMetadata.title}`,
    default: siteMetadata.title,
  },
  description: siteMetadata.description,
  alternates: {
    types: {
      'text/plain': '/llms.txt',
    },
  },
  openGraph: {
    title: siteMetadata.title,
    description: siteMetadata.description,
    url: siteMetadata.siteUrl,
    siteName: siteMetadata.title,
    images: [siteMetadata.socialBanner],
    locale: "en_US",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  twitter: {
    card: "summary_large_image",
    title: siteMetadata.title,
    images: [siteMetadata.socialBanner],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning className={`${dm_sans.variable} ${space_grotesk.variable} ${fira_code.variable} ${jetbrains_mono.variable} ${inter_blog.variable}`}>
      <head>
        <PersonSchema />
      </head>
      {/* <!-- Google tag (gtag.js) --> */}
      <Script async src="https://www.googletagmanager.com/gtag/js?id=G-HVS1V1YG5Z"></Script>
      <Script id="google-analytics" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());

        gtag('config', 'G-HVS1V1YG5Z');`}
      </Script>
      <body className={`${dm_sans.className} antialiased`}>
        <ViewTransitions>
          <ThemeProvider>
            <main className="min-h-screen w-full max-w-4xl mx-auto px-4 sm:px-6">
              {children}
            </main>
            <Footer />
            <FloatingNav />
            <BackToTop />
            <SpeedInsights />
            <Analytics />
          </ThemeProvider>
        </ViewTransitions>
      </body>
    </html>
  )
}
