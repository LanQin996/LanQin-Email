import * as React from "react"

const SEARCH_DEBOUNCE_MS = 300

// Keep typing responsive independently of the server query. In particular,
// IME composition should never issue requests for incomplete Chinese text.
export function useMailSearch() {
  const [input, setInput] = React.useState("")
  const [query, setQuery] = React.useState("")
  const [composing, setComposing] = React.useState(false)

  React.useEffect(() => {
    if (composing || input === query) return
    if (!input) {
      setQuery("")
      return
    }
    const timer = window.setTimeout(() => setQuery(input), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [input, query, composing])

  const inputProps = {
    value: input,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setInput(event.target.value)
    },
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => {
      setInput(event.currentTarget.value)
      setComposing(false)
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (
        event.key !== "Enter" ||
        composing ||
        event.nativeEvent.isComposing ||
        event.keyCode === 229
      )
        return
      event.preventDefault()
      setQuery(event.currentTarget.value)
    },
  }
  return { input, query, inputProps }
}
