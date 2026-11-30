import { z } from 'zod'

export const entityNameText = z.string().trim().min(1)
export const dateOnlyText = z.iso.date()
