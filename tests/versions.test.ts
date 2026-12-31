/// <reference types="node" />
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';

const require = createRequire(import.meta.url);

/**
 * Expo tests one version of each native library per SDK. npm fills loose peer ranges with the newest
 * release instead, which passes every JavaScript check and then fails in the native build.
 */
it('uses the native library versions this Expo SDK supports', () => {
  const satisfies = require('semver/functions/satisfies') as (version: string, range: string) => boolean;
  const supported = require('expo/bundledNativeModules.json') as Record<string, string>;
  const { packages } = require('../package-lock.json') as { packages: Record<string, { version?: string }> };
  const wrong = Object.entries(packages).flatMap(([path, { version }]) => {
    const name = path.replace(/^.*node_modules\//, '');
    const range = supported[name];
    return range && version && !satisfies(version, range) ? [`${name} is ${version}, needs ${range}`] : [];
  });
  expect(wrong).toEqual([]);
});
