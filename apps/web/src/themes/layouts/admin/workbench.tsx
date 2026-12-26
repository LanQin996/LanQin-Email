import { Link } from "react-router-dom"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { AdminOverviewSlots, AdminShellSlots } from "./contract"
import {
  AdminAccount,
  AdminBrand,
  AdminLanguage,
  AdminNavigation,
  AdminContent,
  AdminSignOut,
} from "@lanqin/theme-ui"

export function WorkbenchShell({ brandLabel, accountLabel }: AdminShellSlots) {
  return (
    <div data-lanqin-admin-layout="workbench" className="flex h-svh min-w-0 flex-col bg-muted/20">
      <header className="shrink-0 border-b bg-background">
        <div className="mx-auto flex min-h-14 max-w-[100rem] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-w-0 flex-1 justify-start gap-2 overflow-hidden px-1"
            asChild
          >
            <Link to="/" aria-label={brandLabel}>
              <AdminBrand />
            </Link>
          </Button>
          <div className="flex min-w-0 shrink-0 items-center gap-1 max-sm:[&_[data-admin-shell-detail]]:hidden sm:gap-2">
            <AdminLanguage />
            <Button type="button" variant="ghost" size="sm" className="min-w-0 gap-2 px-1" asChild>
              <Link to="/profile" aria-label={accountLabel}>
                <AdminAccount />
              </Link>
            </Button>
            <AdminSignOut />
          </div>
        </div>
        <AdminNavigation className="mx-auto flex max-w-[100rem] items-center gap-1 overflow-x-auto px-3 pb-2 pt-1.5 sm:px-6" />
      </header>
      <ScrollArea className="min-h-0 flex-1">
        <AdminContent className="mx-auto w-full max-w-[100rem]" />
      </ScrollArea>
    </div>
  )
}

export function WorkbenchOverview({
  metrics,
  status,
  setup,
  domains,
  runtime,
}: AdminOverviewSlots) {
  return (
    <div className="space-y-6">
      {metrics && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{metrics}</div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          {setup}
          {runtime}
        </div>
        <div className="min-w-0 space-y-6">
          {status}
          {domains}
        </div>
      </div>
    </div>
  )
}
