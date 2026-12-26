import { defineTheme } from "@lanqin/theme-sdk"
import { InkLogin, InkReader, InkItem, InkDetail, InkOverview } from "./views"
import "./ink.css"

const ink = defineTheme({
  id: "ink",
  name: "墨笺",
  version: "1.0.0",
  front: { login: InkLogin, reader: InkReader, messageItem: InkItem, messageDetail: InkDetail },
  admin: { Overview: InkOverview },
})

export default ink
