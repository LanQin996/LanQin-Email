import { defineTheme } from "@lanqin/theme-sdk"
import { InkLogin, InkReader, InkItem, InkOverview } from "./views"
import "./ink.css"

const ink = defineTheme({
  id: "ink",
  name: "墨笺",
  version: "1.0.0",
  front: { login: InkLogin, reader: InkReader, messageItem: InkItem },
  admin: { Overview: InkOverview },
})

export default ink
