import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  FileText,
  Globe,
  House,
  Inbox,
  Megaphone,
  Percent,
  Store,
  Tag,
  Users,
} from "lucide-react";
import { AppShell, type NavSection, type Props } from "./AppShell";

const NAV: NavSection[] = [
  {
    id: "main",
    items: [
      { id: "home", label: "Home", icon: House },
      { id: "orders", label: "Orders", icon: Inbox, count: 12 },
      { id: "products", label: "Products", icon: Tag },
      { id: "customers", label: "Customers", icon: Users },
      { id: "content", label: "Content", icon: FileText },
      { id: "analytics", label: "Analytics", icon: BarChart3 },
      { id: "marketing", label: "Marketing", icon: Megaphone },
      { id: "discounts", label: "Discounts", icon: Percent },
    ],
  },
  {
    id: "channels",
    label: "Sales channels",
    items: [
      { id: "online-store", label: "Online store", icon: Globe },
      { id: "point-of-sale", label: "Point of sale", icon: Store },
    ],
  },
];

type DemoProps = Partial<Props> & { children?: ReactNode };

export default function Demo({ children, ...props }: DemoProps) {
  const [current, setCurrent] = useState(props.current ?? "home");
  const [collapsed, setCollapsed] = useState(!!props.collapsed);
  const [menuOpen, setMenuOpen] = useState(!!props.userMenuOpen);

  useEffect(() => setCurrent(props.current ?? "home"), [props.current]);
  useEffect(() => setCollapsed(!!props.collapsed), [props.collapsed]);
  useEffect(() => setMenuOpen(!!props.userMenuOpen), [props.userMenuOpen]);

  return (
    <AppShell
      nav={NAV}
      title="Home"
      storeName="Northwind Goods"
      userName="Maya Ortiz"
      searchLabel="Search"
      {...props}
      current={current}
      onNavigate={setCurrent}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      userMenuOpen={menuOpen}
      onUserMenuOpenChange={setMenuOpen}
    >
      {children}
    </AppShell>
  );
}
