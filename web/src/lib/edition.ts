// SPDX-FileCopyrightText: 2026 Ruting <ruting2819@gmail.com>
// SPDX-License-Identifier: Apache-2.0
/// <reference types="vite/client" />

export type AppEdition = 'cn' | 'global';

export const EDITION: AppEdition =
  import.meta.env.VITE_EDITION === 'global' ? 'global' : 'cn';

export const IS_GLOBAL: boolean = EDITION === 'global';

export const APP_PACKAGE_ID: string = IS_GLOBAL
  ? 'com.ruting.chronocore.global'
  : 'com.ruting.chronocore';

/**
 * Compile-time edition selector.
 * Vite/esbuild statically folds IS_GLOBAL during production builds so the unused
 * language branch is dead-code eliminated from the bundle.
 */
export function L<T>(zh: T, en: T): T {
  return IS_GLOBAL ? en : zh;
}
