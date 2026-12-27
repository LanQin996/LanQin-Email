import React from "react"
import ReactDOM from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Navigate, RouterProvider, createBrowserRouter } from "react-router-dom"
import { Toaster } from "@/components/ui/toaster"
import { LanguageDomSync } from "@/lib/language"
import { initializeColorMode } from "@/lib/theme"
import { SiteTitleSync } from "@/components/site-title-sync"
import { ProtectedLayout } from "@/components/protected-layout"
import { AdminOnly } from "@/components/admin-only"
import { TemplateLayoutScope } from "@/components/template-layout-scope"
import { RouteFailure } from "@/components/route-failure"
// Profile is reachable from every layout, including long-lived tabs across deploys.
import { ProfilePage } from "@/pages/profile"
import "./index.css"
import "./themes/classic/styles.css"

const LoginPage = React.lazy(() =>
  import("@/pages/login").then((module) => ({ default: module.LoginPage }))
)
const RegisterPage = React.lazy(() =>
  import("@/pages/register").then((module) => ({ default: module.RegisterPage }))
)
const MailPage = React.lazy(() =>
  import("@/pages/mail").then((module) => ({ default: module.MailPage }))
)
const AdminPage = React.lazy(() =>
  import("@/pages/admin").then((module) => ({ default: module.AdminPage }))
)
const NotFoundPage = React.lazy(() =>
  import("@/pages/not-found").then((module) => ({ default: module.NotFoundPage }))
)

function publicFrontPage(element: React.ReactNode) {
  return <TemplateLayoutScope surface="front">{lazyPage(element)}</TemplateLayoutScope>
}

function lazyPage(element: React.ReactNode) {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-background" />}>
      {element}
    </React.Suspense>
  )
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 10_000 } },
})
const router = createBrowserRouter([
  {
    errorElement: <RouteFailure />,
    children: [
      { path: "/login", element: publicFrontPage(<LoginPage />) },
      { path: "/register", element: publicFrontPage(<RegisterPage />) },
      {
        path: "/",
        element: <ProtectedLayout />,
        children: [
          { index: true, element: lazyPage(<MailPage />) },
          { path: "mail", element: <Navigate to="/" replace /> },
          { path: "mail/starred", element: <Navigate to="/" replace /> },
          { path: "profile", element: <ProfilePage /> },
          { path: "admin", element: <AdminOnly>{lazyPage(<AdminPage />)}</AdminOnly> },
        ],
      },
      { path: "*", element: lazyPage(<NotFoundPage />) },
    ],
  },
])

initializeColorMode()

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <SiteTitleSync />
      <Toaster />
      <LanguageDomSync />
    </QueryClientProvider>
  </React.StrictMode>
)
