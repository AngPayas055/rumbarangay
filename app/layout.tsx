import "./style.css";
export const metadata = {
  title: "RUMBARANGAY",
  appleWebApp: {
    capable: true,
    title: "Rumbarangay",
    statusBarStyle: "black-translucent",
  },
  icons: { apple: "/kart-192.png" },
};
export const viewport = {
  themeColor: "#10203b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          rel="manifest"
          href="/manifest.webmanifest"
          crossOrigin="use-credentials"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
