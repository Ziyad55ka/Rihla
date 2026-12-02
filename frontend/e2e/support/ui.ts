import { expect, type Browser, type Page, type TestInfo } from '@playwright/test'
import { translate, type Language } from '../../src/lib/language'
import type { TestUser } from './data'

/** The phone project runs in Arabic, the desktop project in English. */
export function languageOf(testInfo: TestInfo): Language {
  return testInfo.project.name.endsWith('-ar') ? 'ar' : 'en'
}

/** The app's own words in the test's language, so one test covers both. */
export function words(language: Language) {
  return (text: string, values: Record<string, string | number> = {}) => translate(language, text, values)
}

export async function openPage(browser: Browser, testInfo: TestInfo): Promise<Page> {
  const context = await browser.newContext({ ...testInfo.project.use })
  const page = await context.newPage()
  const language = languageOf(testInfo)
  await page.addInitScript((value) => { try { localStorage.setItem('rihla-language', value) } catch { /* private mode */ } }, language)
  return page
}

export async function signIn(page: Page, user: TestUser, language: Language, path = '/login') {
  const t = words(language)
  await page.goto(path)
  await page.locator('#account-email').fill(user.email)
  await page.locator('#account-password').fill(user.password)
  await page.getByRole('button', { name: t('Let’s go') }).click()
  await expect(page).toHaveURL(/\/trips/)
}

/** The trip id from a /trips/<id>… address. */
export function tripIdFrom(url: string): string {
  const match = /\/trips\/([0-9a-f-]{36})/.exec(url)
  if (!match) throw new Error(`No trip in ${url}`)
  return match[1]
}
