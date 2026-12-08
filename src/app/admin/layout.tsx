import { themeBootScript } from "@/components/admin/theme";
import "./workspace.css";

export const metadata = {
  title: { default: "მართვის პანელი", template: "%s · მართვის პანელი" },
  description: "მაღაზიის ადმინისტრირება",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-workspace">
    {/* Applies the saved light/dark choice before the first paint. */}
    <script dangerouslySetInnerHTML={{ __html: themeBootScript }}/>
    <a href="#admin-content" className="skip-link">შიგთავსზე გადასვლა</a>
    {children}
  </div>;
}
