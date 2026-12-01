// Copied from Tremor (https://github.com/tremorlabs/tremor, commit ca4d588), Apache License 2.0.
// Copyright Tremor Labs, Inc. Local changes: import paths.
// Tremor cx [v0.0.0]

import clsx, { type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cx(...args: ClassValue[]) {
  return twMerge(clsx(...args))
}
