import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-xl border-2 border-ink/80 bg-paper-light px-4 font-sans text-base text-ink shadow-[inset_0_2px_0_rgb(31_26_20/0.06)] transition-[border-color,box-shadow,transform] duration-200 outline-none placeholder:text-ink-3 focus-visible:border-pen focus-visible:shadow-[3px_3px_0_var(--pen-blue)] focus-visible:outline-none aria-invalid:border-redpen aria-invalid:shadow-[3px_3px_0_var(--pen-red)] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Input }
