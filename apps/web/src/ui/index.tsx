import { type ComponentProps, useEffect, useRef } from 'react'
export function Button(props: ComponentProps<'button'>) {
  return <button type="button" {...props} />
}
export function Title({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])
  return (
    <h1 tabIndex={-1} ref={ref}>
      {children}
    </h1>
  )
}
export function ErrorNote({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null
}
