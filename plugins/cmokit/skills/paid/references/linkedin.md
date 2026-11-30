---
schema_version: 1
as_of: 2026-11-29
last_full_review: 2026-11-29
---

# LinkedIn ads

What a brand needs on LinkedIn to promote a post, how to find what is wrong, and a browser guide for
each step with no API. Kept current by the monthly refresh, like the content skill's AI content
rules: see that skill's `references/REFRESH.md`. Each entry has its source, evidence, `verified_on`
and `status` (`current`, `needs_verification` or `unfetchable`).

LinkedIn's Help Center could not be read when this was written, so most guides rest on LinkedIn's
API documentation and marketing pages and are marked `needs_verification`: follow them, and when the
page differs, describe what it shows and don't guess.

Tool names are CMOKit's paid tools, used only when they are in your tool list.

## Changed

* 2026-11-29: First version, from LinkedIn's API documentation on Microsoft Learn and its business
  pages, read on 2026-11-28 and 2026-11-29.

## The setup chain

| Piece | Ready when | Read it by |
|---|---|---|
| 1. A post to promote | Public, posted by the brand's Page or by the person | The post's link, pasted by the person |
| 2. A company Page, to promote as the brand | The person is its super admin or content admin | `organizationAcls` |
| 3. An ad account | Belongs to that Page | The ad account's Page reference |
| 4. A role on the ad account | Campaign manager or above | `adAccountUsers` |
| 5. Billing | Set up | `billingConfigured` true, no `BILLING_HOLD` |

### L-1
- rule: A member's profile and a company Page are separate. An ad account belongs to one Page, and the Page it belongs to can't be changed. Page roles and ad account roles are separate grants. No API creates a Page or adds a payment method.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads/account-structure/create-and-manage-accounts?view=li-lms-2026-03 ; https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads/account-structure/account-access-controls
- source_type: primary
- evidence: "There should be exactly one user with this role per account." (the billing admin)
- verified_on: 2026-11-29
- status: current

### L-2
- rule: Ad account roles, from least to most: viewer, creative manager (ads), campaign manager (campaigns and ads), account manager (also account data and users), billing admin (also billing, one per account). Page roles include super admin, content admin (posts and boosts) and analyst.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads/account-structure/account-access-controls ; https://learn.microsoft.com/en-us/linkedin/marketing/community-management/organizations/organization-access-control-by-role
- source_type: primary
- evidence: "There should be exactly one user with this role per account."
- verified_on: 2026-11-29
- status: current

### L-3
- rule: The Boost API boosts a Page's or a member's post. It finds the ad account, or creates one, and returns a `billingUrl`: billing is set up only on that LinkedIn page. Member boosting is rolling out gradually; its status call says whether the person has it. Scopes `rw_member_boost` and `rw_organization_boost`. CMOKit can't list a member's posts, so the person pastes the post's link.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/boost/boost-overview?view=li-lms-2026-11 ; https://learn.microsoft.com/en-us/linkedin/marketing/community-management/boost/member-post-boost?view=li-lms-2026-11
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

### L-4
- rule: Boosting from a Page needs at least the content admin role on it, and campaign manager or above to charge an existing ad account. Carousel or multi-image posts, polls and document posts can't be boosted, and a post can be boosted from the Page once.
- source_url: https://business.linkedin.com/content/dam/lem/business/en/advertise/ads/boosting/lms-boosting-getting-started-guide.pdf
- source_type: primary
- evidence: "at least a 'content admin' of the company page."
- verified_on: 2026-11-29
- status: needs_verification

### L-5
- rule: Thought Leader Ads run a member's post as the Page's ad. LinkedIn sends the member a notification to approve or decline; only image and video posts qualify, and the advertiser can't edit the text. No API.
- source_url: https://business.linkedin.com/advertise/ads/sponsored-content/thought-leader-ads ; https://business.linkedin.com/advertise/ads/sponsored-content/thought-leader-ads/specs
- source_type: primary
- evidence: "LinkedIn sends the member a notification asking them to approve or decline."
- verified_on: 2026-11-29
- status: current

### L-6
- rule: Access tokens last 60 days; refresh tokens, for approved partners only, last 365 days. API versions are retired about a year after release.
- source_url: https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow ; https://learn.microsoft.com/en-us/linkedin/shared/authentication/programmatic-refresh-tokens
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

## Troubleshooting

| Problem | How it shows | Fix |
|---|---|---|
| No Page role, or the wrong one | `organizationAcls` | LG-2, by a super admin |
| Ad account belongs to another Page | The ad account's Page reference | A new ad account for the right Page (LG-3) |
| No ad account role | `adAccountUsers` | LG-4, by an account manager or billing admin |
| Billing not set up | `servingStatus` `BILLING_HOLD`, `billingConfigured` false | LG-5 |
| Post can't be boosted | Boost status `INELIGIBLE` with a reason, such as not public | Make it public, or pick another post |
| Member boosting not available yet | The Boost status call | Boost as the Page instead |
| Thought Leader permission missing | Not shown by the API | LG-7: the member approves |
| Missing scope or expired token | 401 or 403; the token's age | Connect again with the setup card's button |

### L-7
- rule: The fields and states in the troubleshooting table.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/boost/boost-overview?view=li-lms-2026-11 ; https://learn.microsoft.com/en-us/linkedin/marketing/usecases/foundations/statuses?view=li-lms-2026-07
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

## Browser guides

Do the desktop web flow in your browser, signed in as the person.

### LG-1
- step: Create a company Page.
- page: https://www.linkedin.com/company/setup/new/
- do: Choose "Company". Fill the brand's name and what the page asks, such as size and industry, with what the person has given. Tick the box confirming the person may act for the organization, which is their declaration: ask them first. Then "Create page".
- done_when: The new Page opens, with the person as super admin.
- confirm: `organizationAcls` shows the person as `ADMINISTRATOR` on it.
- note: LinkedIn may ask for a profile at least 7 days old, with the organization as employer and a confirmed email on its domain.
- source_url: https://nonprofit.linkedin.com/resource-hub/getting-started/create-a-page
- source_type: primary
- evidence: none quoted; the Help Center article could not be read.
- verified_on: 2026-11-29
- status: needs_verification

### LG-2
- step: Give a person a Page role, or ask for one.
- page: The Page's admin view, "Admin tools", then "Manage admins".
- do: As a super admin: "Add admin", search for the member, choose the role, "Save". Requests from others are approved in the Page's "Activity" tab. When someone else is the super admin, say who, and on the person's yes request access from their account.
- done_when: The member is listed under "Page admins".
- confirm: `organizationAcls` shows the role `APPROVED`.
- source_url: https://nonprofit.linkedin.com/blog/2022/05/how-to-grant-admin-access-to-your-nonprofits-linkedin-page
- source_type: primary
- evidence: "Employees and volunteers at your organization can also request admin access."
- verified_on: 2026-11-29
- status: needs_verification

### LG-3
- step: Create an ad account for the Page, where the API isn't available to CMOKit.
- page: https://www.linkedin.com/campaignmanager/
- do: Create an account, choose the currency, and pick the brand's Page. Tell the person the Page can't be changed later.
- done_when: The account opens in Campaign Manager.
- confirm: The ad account's Page reference is the brand's Page.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads/account-structure/create-and-manage-accounts?view=li-lms-2026-03
- source_type: primary
- evidence: none quoted; the Help Center article could not be read.
- verified_on: 2026-11-29
- status: needs_verification

### LG-4
- step: Give a person a role on the ad account.
- page: https://www.linkedin.com/campaignmanager/, the ad account's settings, "Manage access".
- do: Add the member and choose the least role they need, usually campaign manager.
- done_when: The member is listed with that role.
- confirm: `adAccountUsers` shows the role.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/integrations/ads/account-structure/account-access-controls
- source_type: primary
- evidence: none quoted; the Help Center article could not be read.
- verified_on: 2026-11-29
- status: needs_verification

### LG-5
- step: Set up billing. The person types the card.
- page: The Boost API's `billingUrl` when there is one, otherwise the ad account's billing in Campaign Manager.
- do: Open the page and tell the person to type the card there; never type it yourself.
- done_when: The page shows the card saved.
- confirm: `billingConfigured` is true and no campaign shows `BILLING_HOLD`.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/boost/boost-overview?view=li-lms-2026-11
- source_type: primary
- evidence: none quoted; the Help Center article could not be read.
- verified_on: 2026-11-29
- status: needs_verification

### LG-6
- step: Get a post's link, for the person to paste.
- page: The post on LinkedIn.
- do: The post's three dots, then "Copy link to post".
- done_when: The person has pasted the link.
- confirm: The Boost status call accepts the post.
- source_url: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/boost/member-post-boost?view=li-lms-2026-11
- source_type: primary
- evidence: none quoted; whether the Boost API accepts an ID taken from the link is untested.
- verified_on: 2026-11-29
- status: needs_verification

### LG-7
- step: A member approves a Thought Leader Ad, in their own session.
- page: The member's LinkedIn notifications.
- do: Open the notification asking to promote their post, and approve or decline. The choice is theirs: do it only on their yes, signed in as them.
- done_when: The notification shows the request answered.
- confirm: The post appears as approved in Campaign Manager's thought leader posts.
- source_url: https://business.linkedin.com/advertise/ads/sponsored-content/thought-leader-ads
- source_type: primary
- evidence: "LinkedIn sends the member a notification asking them to approve or decline."
- verified_on: 2026-11-29
- status: needs_verification
