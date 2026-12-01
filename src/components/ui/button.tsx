import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-transparent font-sans text-sm font-medium tracking-[-0.005em] whitespace-nowrap outline-none select-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-pen text-primary-foreground shadow-[0_1px_2px_rgb(28_25_20/0.12),inset_0_1px_0_rgb(255_255_255/0.08)] hover:bg-[var(--pen-blue-deep)]",
        outline: "border-ink/15 bg-paper-light text-ink shadow-[0_1px_2px_rgb(28_25_20/0.05)] hover:border-ink/25 hover:bg-paper-deep/50",
        secondary: "bg-paper-deep text-ink hover:bg-[color-mix(in_oklab,var(--paper-deep)_85%,var(--ink))]",
        ghost: "bg-transparent text-ink-2 hover:bg-paper-deep/70 hover:text-ink",
        destructive: "bg-redpen text-primary-foreground shadow-[0_1px_2px_rgb(28_25_20/0.12)] hover:bg-[color-mix(in_oklab,var(--pen-red)_88%,black)]",
        link: "h-auto bg-transparent px-0 text-pen underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "h-10 px-4",
        xs: "h-7 rounded-md px-2 text-xs",
        sm: "h-8 rounded-md px-3 text-[0.8125rem]",
        lg: "h-11 px-5 text-[0.9375rem]",
        icon: "size-10",
        "icon-xs": "size-7 rounded-md",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-11",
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
