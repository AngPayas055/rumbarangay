import "./style.css";
export const metadata = { title: "Rumbarangay | Practice Circuit" };
export const viewport = {
  themeColor: "#10203b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
