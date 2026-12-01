import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-lg border border-ink/15 bg-paper-light px-3.5 font-sans text-[0.9375rem] text-ink shadow-[0_1px_2px_rgb(28_25_20/0.04)] transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-ink-3 hover:border-ink/25 focus-visible:border-pen focus-visible:shadow-[0_0_0_3px_color-mix(in_oklab,var(--pen-blue)_18%,transparent)] focus-visible:outline-none aria-invalid:border-redpen aria-invalid:shadow-[0_0_0_3px_color-mix(in_oklab,var(--pen-red)_15%,transparent)] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Input }
