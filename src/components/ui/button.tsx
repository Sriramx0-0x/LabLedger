import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-ink font-sans text-sm font-semibold whitespace-nowrap outline-none select-none transition-[transform,box-shadow,background-color] duration-150 ease-[var(--ease-out)] hover:-translate-x-px hover:-translate-y-px active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-pen text-primary-foreground shadow-[3px_3px_0_var(--ink)] hover:shadow-[5px_5px_0_var(--ink)]",
        outline: "bg-paper-light text-ink shadow-[3px_3px_0_var(--ink)] hover:shadow-[5px_5px_0_var(--ink)] hover:bg-accent",
        secondary: "bg-marker text-ink shadow-[3px_3px_0_var(--ink)] hover:shadow-[5px_5px_0_var(--ink)]",
        ghost: "border-transparent bg-transparent text-ink hover:bg-paper-deep hover:translate-x-0 hover:translate-y-0 active:translate-x-0 active:translate-y-0",
        destructive: "bg-redpen text-primary-foreground shadow-[3px_3px_0_var(--ink)] hover:shadow-[5px_5px_0_var(--ink)]",
        link: "border-transparent bg-transparent px-0 text-pen underline-offset-4 hover:underline hover:translate-x-0 hover:translate-y-0",
      },
      size: {
        default: "h-10 px-4",
        xs: "h-7 rounded-lg px-2 text-xs",
        sm: "h-8 rounded-lg px-3 text-[0.8rem]",
        lg: "h-12 px-6 text-base",
        icon: "size-10",
        "icon-xs": "size-7 rounded-lg",
        "icon-sm": "size-8 rounded-lg",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
