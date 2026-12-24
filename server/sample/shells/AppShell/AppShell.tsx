import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, Search, Settings, UserRound } from "lucide-react";
import { Avatar } from "@ds/Avatar/Avatar";
import { Badge } from "@ds/Badge/Badge";
import { Button } from "@ds/Button/Button";
import { Menu, type MenuSection } from "@ds/Menu/Menu";
import "./AppShell.css";

export type NavItem = { id: string; label: string; icon: LucideIcon; count?: number; href?: string };
export type NavSection = { id: string; label?: string; items: NavItem[] };

export type Props = {
  /** Navigation, in groups. A group with a label gets a small heading. */
  nav: NavSection[];
  /** Id of the nav item for the page on screen. */
  current?: string;
  /** Page title, used as the name of the page region. */
  title?: string;
  storeName: string;
  userName: string;
  /** Text on the search button in the side navigation. */
  searchLabel?: string;
  onSearch?: () => void;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  userMenuOpen?: boolean;
  onUserMenuOpenChange?: (open: boolean) => void;
  onUserAction?: (id: string) => void;
  onNavigate?: (id: string) => void;
  children?: ReactNode;
};

const ACCOUNT: MenuSection[] = [
  {
    id: "account",
    items: [
      { id: "profile", label: "Profile", icon: UserRound },
      { id: "settings", label: "Store settings", icon: Settings },
    ],
  },
  { id: "session", items: [{ id: "sign-out", label: "Sign out", icon: LogOut }] },
];

export function AppShell({
  nav,
  current,
  title,
  storeName,
  userName,
  searchLabel = "Search",
  onSearch,
  collapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  userMenuOpen,
  onUserMenuOpenChange,
  onUserAction,
  onNavigate,
  children,
}: Props) {
  const [innerCollapsed, setInnerCollapsed] = useState(defaultCollapsed);
  const isCollapsed = collapsed ?? innerCollapsed;
  const setCollapsed = (next: boolean) => {
    if (collapsed === undefined) setInnerCollapsed(next);
    onCollapsedChange?.(next);
  };
  const HandleIcon = isCollapsed ? ChevronRight : ChevronLeft;
  const handleLabel = isCollapsed ? "Expand navigation" : "Collapse navigation";

  return (
    <div className="ds-app-shell" data-part="root">
      <div className="ds-app-shell__frame" data-collapsed={isCollapsed || undefined}>
        <header className="ds-app-shell__bar" data-part="top-bar">
          <div className="ds-app-shell__store" data-part="store">
            <Avatar name={storeName} kind="organization" size="sm" />
            <span className="ds-app-shell__store-name" title={storeName}>
              {storeName}
            </span>
          </div>
          <div className="ds-app-shell__account" data-part="account">
            <Avatar name={userName} size="sm" />
            <Menu
              sections={ACCOUNT}
              triggerLabel={`Account menu for ${userName}`}
              triggerIcon={ChevronDown}
              iconOnlyTrigger
              align="end"
              open={userMenuOpen}
              onOpenChange={onUserMenuOpenChange}
              onAction={onUserAction}
              label="Account"
            />
          </div>
        </header>

        <nav className="ds-app-shell__nav" aria-label="Main" data-part="side-nav">
          <div className="ds-app-shell__search" data-part="search">
            {isCollapsed ? (
              <Button label={searchLabel} kind="secondary" size="sm" icon={Search} iconOnly onClick={() => onSearch?.()} />
            ) : (
              <>
                <span className="ds-app-shell__search-full">
                  <Button label={searchLabel} kind="secondary" size="sm" icon={Search} fullWidth onClick={() => onSearch?.()} />
                </span>
                <span className="ds-app-shell__search-icon">
                  <Button label={searchLabel} kind="secondary" size="sm" icon={Search} iconOnly onClick={() => onSearch?.()} />
                </span>
              </>
            )}
          </div>
          {nav.map((section) => (
            <div key={section.id} className="ds-app-shell__section" data-part="nav-section">
              {section.label && <p className="ds-app-shell__section-label">{section.label}</p>}
              <ul className="ds-app-shell__list" role="list">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isCurrent = item.id === current;
                  return (
                    <li key={item.id}>
                      <a
                        className="ds-app-shell__item"
                        data-part="nav-item"
                        href={item.href ?? "#"}
                        aria-current={isCurrent ? "page" : undefined}
                        title={isCollapsed ? item.label : undefined}
                        onClick={(e) => {
                          if (onNavigate) {
                            e.preventDefault();
                            onNavigate(item.id);
                          }
                        }}
                      >
                        <Icon className="ds-app-shell__icon" aria-hidden="true" />
                        <span className="ds-app-shell__label">{item.label}</span>
                        {item.count ? (
                          <span className="ds-app-shell__count">
                            <Badge label={String(item.count)} size="sm" />
                          </span>
                        ) : null}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <main className="ds-app-shell__main" aria-label={title} data-part="content">
          <span className="ds-app-shell__seam" data-part="collapse-handle">
            <button
              type="button"
              className="ds-app-shell__handle"
              aria-label={handleLabel}
              aria-expanded={!isCollapsed}
              title={handleLabel}
              onClick={() => setCollapsed(!isCollapsed)}
            >
              <HandleIcon className="ds-app-shell__handle-icon" aria-hidden="true" />
            </button>
          </span>
          <div className="ds-app-shell__sheet" data-part="sheet">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
