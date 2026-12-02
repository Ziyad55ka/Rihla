import { expect, test, type Page } from '@playwright/test'
import { createUser, recordTrip, startRun, type TestUser } from './support/data'
import { languageOf, openPage, signIn, tripIdFrom, words } from './support/ui'

/**
 * The whole trip with three people, on a phone in Arabic and on a desktop in
 * English. Proposals come from the demo file (PROPOSALS_DEMO_MODE), so it costs
 * nothing and is the same every run. Only the AI revision is mocked, because demo
 * mode has no AI.
 */
test('three people plan a trip from start to the final plan', async ({ browser }, testInfo) => {
  const language = languageOf(testInfo)
  const t = words(language)
  const phone = testInfo.project.name.startsWith('phone')
  const run = startRun(`e2e-journey-${language}`)
  const [admin, ziyad, ali] = [
    await createUser(run, 'Sara Admin'), await createUser(run, 'Ziyad'), await createUser(run, 'Ali'),
  ]
  const title = `[TEST] Journey ${run}`

  const section = async (page: Page, name: 'members' | 'preferences' | 'proposals' | 'final') => {
    if (phone) await page.locator(`#trip-tab-${name}`).click()
  }
  const enterPreferences = async (page: Page, tripId: string) => {
    await page.goto(`/trips/${tripId}/preferences`)
    await page.locator('#departure-city').fill('Riyadh')
    await page.locator('#maximum-budget').fill('15000')
    await page.locator('#available-start').fill('2026-12-12')
    await page.locator('#available-end').fill('2026-12-18')
    await page.getByRole('button', { name: t('Save preferences') }).click()
    // Saving returns to the trip page.
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`))
  }

  const adminPage = await openPage(browser, testInfo)
  let tripId = ''
  let invitation = ''
  await test.step('the administrator creates the trip and invites two people', async () => {
    await signIn(adminPage, admin, language)
    await adminPage.goto('/trips/new')
    await adminPage.locator('#trip-title').fill(title)
    await adminPage.getByRole('button', { name: t('Create trip') }).click()
    await expect(adminPage).toHaveURL(/\/trips\/[0-9a-f-]{36}$/)
    tripId = tripIdFrom(adminPage.url())
    recordTrip(run, tripId, title)
    await section(adminPage, 'members')
    await adminPage.getByRole('button', { name: t('Invite members') }).click()
    invitation = await adminPage.locator(`#trip-invitation-${tripId}`).inputValue()
    expect(invitation).toContain('#invite=')
  })

  const memberPages: Page[] = []
  for (const member of [ziyad, ali]) {
    await test.step(`${member.name} joins with the invitation link`, async () => {
      const page = await openPage(browser, testInfo)
      await page.goto(invitation.replace(/^https?:\/\/[^/]+/, ''))
      await expect(page.getByText(t('Your group is waiting. Login or sign up to continue with your invitation.'))).toBeVisible()
      await page.locator('#account-email').fill(member.email)
      await page.locator('#account-password').fill(member.password)
      await page.getByRole('button', { name: t('Let’s go') }).click()
      await page.getByRole('button', { name: t('Join trip') }).click()
      await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`))
      memberPages.push(page)
    })
  }

  await test.step('the trip says who it is waiting for, by name', async () => {
    await enterPreferences(adminPage, tripId)
    await adminPage.goto(`/trips/${tripId}`)
    await section(adminPage, 'preferences')
    const waiting = adminPage.locator('.planning-waiting').first()
    await expect(waiting).toContainText('Ziyad')
    await expect(waiting).toContainText('Ali')
  })

  await test.step('everyone enters preferences', async () => {
    await enterPreferences(memberPages[0], tripId)
    await enterPreferences(memberPages[1], tripId)
  })

  await test.step('the administrator generates the proposals', async () => {
    await adminPage.goto(`/trips/${tripId}`)
    await section(adminPage, 'proposals')
    await adminPage.getByRole('button', { name: t('Generate proposals') }).click()
    await expect(adminPage.getByRole('link', { name: t('View details') }).first()).toBeVisible({ timeout: 60_000 })
    expect(await adminPage.getByRole('link', { name: t('View details') }).count()).toBe(3)
  })

  if (!phone) {
    await test.step('they compare two proposals side by side', async () => {
      await adminPage.getByRole('button', { name: t('Compare proposals') }).click()
      const toggles = adminPage.locator('.compare-card-toggle')
      await toggles.nth(0).click()
      await toggles.nth(1).click()
      await adminPage.getByRole('button', { name: t('Compare selected ({count})', { count: '2' }) }).click()
      await expect(adminPage.getByRole('dialog', { name: t('Compare proposals') })).toBeVisible()
      await adminPage.getByRole('button', { name: t('Change selection') }).click()
      await adminPage.getByRole('button', { name: t('Cancel') }).click()
    })
  }

  await test.step('the administrator opens one and requests a change', async () => {
    await adminPage.getByRole('link', { name: t('View details') }).first().click()
    await expect(adminPage).toHaveURL(/\/proposals\//)
    // Demo mode has no AI, so the revision answer is mocked; the page flow is real.
    await adminPage.route('**/revise', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"revision":2}' }))
    await adminPage.getByRole('button', { name: t('Request a change') }).click()
    await adminPage.locator('.feedback-form textarea').fill('Add a football stadium tour')
    await adminPage.getByRole('button', { name: t('Revise this proposal') }).click()
    await expect(adminPage.getByText(t('Revision {number} saved.', { number: 2 }))).toBeVisible()
    await adminPage.unroute('**/revise')
  })

  await test.step('the administrator finalizes after confirming', async () => {
    await expect(adminPage.getByText(t('Ready to approve'))).toBeVisible()
    await adminPage.getByRole('button', { name: t('Approve this proposal') }).click()
    await expect(adminPage.getByText(t('Are you sure?'))).toBeVisible()
    await adminPage.getByRole('button', { name: t('Yes, approve') }).click()
    await expect(adminPage.getByText(t('Approved proposal'))).toBeVisible()
  })

  await test.step('members read the final plan', async () => {
    const page = memberPages[0]
    await page.goto(`/trips/${tripId}/final-plan`)
    await expect(page.getByText(t('Final plan')).first()).toBeVisible()
    await expect(page.getByText('Sara Admin')).toBeVisible()
    await expect(page.getByText(t('Your daily plan'))).toBeVisible()
    await expect(page.getByText(t('Your costs'))).toBeVisible()
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(wide, 'no sideways scrolling on the final plan').toBe(false)
  })

  await test.step('a finalized trip can no longer be left', async () => {
    const page = memberPages[1]
    await page.goto(`/trips/${tripId}`)
    if (phone) await section(page, 'members')
    await expect(page.getByRole('button', { name: t('Leave trip') })).toHaveCount(0)
  })
})

test('a member leaves, and the administrator role passes to another member', async ({ browser }, testInfo) => {
  const language = languageOf(testInfo)
  const t = words(language)
  const phone = testInfo.project.name.startsWith('phone')
  const run = startRun(`e2e-leave-${language}`)
  const users: TestUser[] = [await createUser(run, 'Huda Admin'), await createUser(run, 'Omar'), await createUser(run, 'Lina')]
  const [admin, omar, lina] = users
  const title = `[TEST] Leave ${run}`
  const pages = await Promise.all(users.map(() => openPage(browser, testInfo)))
  const members = async (page: Page) => { if (phone) await page.locator('#trip-tab-members').click() }

  await signIn(pages[0], admin, language)
  await pages[0].goto('/trips/new')
  await pages[0].locator('#trip-title').fill(title)
  await pages[0].getByRole('button', { name: t('Create trip') }).click()
  await expect(pages[0]).toHaveURL(/\/trips\/[0-9a-f-]{36}$/)
  const tripId = tripIdFrom(pages[0].url())
  recordTrip(run, tripId, title)
  await members(pages[0])
  await pages[0].getByRole('button', { name: t('Invite members') }).click()
  const invitation = (await pages[0].locator(`#trip-invitation-${tripId}`).inputValue()).replace(/^https?:\/\/[^/]+/, '')
  for (const [index, member] of [[1, omar], [2, lina]] as const) {
    await pages[index].goto(invitation)
    await pages[index].locator('#account-email').fill(member.email)
    await pages[index].locator('#account-password').fill(member.password)
    await pages[index].getByRole('button', { name: t('Let’s go') }).click()
    await pages[index].getByRole('button', { name: t('Join trip') }).click()
    await expect(pages[index]).toHaveURL(new RegExp(`/trips/${tripId}$`))
  }

  await test.step('a member leaves after confirming the consequence', async () => {
    await members(pages[2])
    await pages[2].getByRole('button', { name: t('Leave trip') }).click()
    await expect(pages[2].getByText(t('Your preferences and activity choices will be removed, and the proposals will need to be generated again.'))).toBeVisible()
    await pages[2].getByRole('button', { name: t('Yes, leave') }).click()
    await expect(pages[2]).toHaveURL(/\/trips$/)
    await expect(pages[2].getByText(title)).toHaveCount(0)
  })

  await test.step('the administrator leaves and Omar becomes the administrator', async () => {
    await pages[0].goto(`/trips/${tripId}`)
    await members(pages[0])
    await pages[0].getByRole('button', { name: t('Leave trip') }).click()
    await expect(pages[0].getByText(t('Who becomes the administrator?'))).toBeVisible()
    await pages[0].getByRole('button', { name: t('Yes, leave') }).click()
    await expect(pages[0]).toHaveURL(/\/trips$/)
    await pages[1].goto(`/trips/${tripId}`)
    await members(pages[1])
    await expect(pages[1].getByText(t('Trip administrator'))).toBeVisible()
    await expect(pages[1].getByRole('button', { name: t('Invite members') })).toBeVisible()
  })
})
