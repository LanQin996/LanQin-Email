import { createContext } from "react"
import { nativeThemes } from "@/themes/native"

export const AdminLayoutContext = createContext("classic")
export const getAdminLayoutTemplate = nativeThemes.admin
