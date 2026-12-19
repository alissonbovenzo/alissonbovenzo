// Fetches everything Alisson's profile README shows into data/. Each source is
// fetched independently; when one fails, the last good value in data/ is kept
// so a flaky API never blanks a number on the profile.
//
// Adapted from the generator of jdx/jdx (github.com/jdx/jdx), whose console
// design, contribution city and parts of the data fetching are ported from
// Giorgi Kobaidze's profile generator (github.com/georgekobaidze/georgekobaidze,
// MIT; see NOTICE). Only public data is read: no token that can see private
// contributions is used, so every number is what a visitor of the profile sees.
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {type Calendar, type Count, type GitHubStats, type Post, type Project, type Snapshot, slugify} from './data.ts';
import {BLOG_URL, FEATURED, LOGIN} from './profile.ts';

const token = process.env.GITHUB_TOKEN;

function warn(title: string, message: string): void {
	console.warn(process.env.GITHUB_ACTIONS ? `::warning title=${title}::${message}` : `warn: ${title}: ${message}`);
}

async function get(url: string, init: RequestInit = {}): Promise<Response> {
	const res = await fetch(url, {...init, signal: AbortSignal.timeout(30_000)});
	if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
	return res;
}

async function github<T>(path: string): Promise<T> {
	const headers: Record<string, string> = {
		accept: 'application/vnd.github+json',
		'x-github-api-version': '2022-11-28',
		'user-agent': `${LOGIN}-profile`,
	};
	if (token) headers.authorization = `Bearer ${token}`;
	return (await get(`https://api.github.com/${path}`, {headers})).json() as Promise<T>;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);

// ───────────────────────────── projects ─────────────────────────────
export type Repo = {
	name: string; full_name: string; description: string | null; language: string | null; fork: boolean;
	archived: boolean; private: boolean; stargazers_count: number; forks_count: number; html_url: string; homepage: string | null;
};

async function listRepos(): Promise<Repo[]> {
	const all: Repo[] = [];
	for (let page = 1; ; page++) {
		const repos = await github<Repo[]>(`users/${LOGIN}/repos?type=owner&per_page=100&page=${page}`);
		all.push(...repos);
		if (repos.length < 100) break;
	}
	return all;
}

async function fetchProjects(repos: Repo[]): Promise<Project[]> {
	const byName = new Map(repos.map(r => [r.name, r]));
	const out: Project[] = [];
	for (const f of FEATURED) {
		const r = byName.get(f.repo);
		if (!r || r.fork || r.private) {
			warn('projects', `${f.repo} is not a public repo of ${LOGIN} any more; skipped`);
			continue;
		}
		const stars = r.stargazers_count;
		out.push({
			name: f.repo,
			repo: r.full_name,
			kind: f.kind || r.language || 'repo',
			description: f.description,
			tagline: f.tagline,
			install: `git clone ${r.name}`,
			stars: stars >= 1000 ? `${(stars / 1000).toFixed(1)}k` : String(stars),
			href: r.html_url,
			logo: f.icon,
		});
	}
	return out;
}

// Logos are language/tool icons from Simple Icons (CC0), tinted for the dark console.
async function fetchLogos(projects: Project[]): Promise<void> {
	const icons = await import('simple-icons') as unknown as Record<string, {path: string} | undefined>;
	const files = new Map<string, string>();
	for (const p of projects) {
		const icon = icons[p.logo];
		if (!icon) continue;
		files.set(`${slugify(p.name)}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#7df9ff" d="${icon.path}"/></svg>`);
	}
	await rm('data/logos', {recursive: true, force: true});
	await mkdir('data/logos', {recursive: true});
	for (const [name, buf] of files) await writeFile(`data/logos/${name}`, buf);
}

// ───────────────────────────── blog posts ─────────────────────────────
// The public blog at alissonbovenzo.github.io (Hexo) lists its posts on the
// front page with the posted date and reading time.
function decode(s: string): string {
	return s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

async function fetchPosts(): Promise<Post[]> {
	const html = await (await get(BLOG_URL)).text();
	const posts: Post[] = [];
	const seen = new Set<string>();
	for (const art of html.match(/<article[\s\S]*?<\/article>/g) ?? []) {
		const title = art.match(/<h1[^>]*>\s*<a[^>]*href="(\/\d{4}\/\d{2}\/\d{2}\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/);
		const dm = art.match(/Postado[\s\S]*?<time[^>]*>(\d{2})-(\d{2})-(\d{4})<\/time>/);
		const date = dm ? [null, `${dm[3]}-${dm[2]}-${dm[1]}`] : null;
		if (!title || !date || seen.has(title[1])) continue;
		seen.add(title[1]);
		const rt = art.match(/(um|uma|\d+)\s+minutos?\s+lidos?/);
		const reading = rt ? (/^\d+$/.test(rt[1]) ? Number(rt[1]) : 1) : 0;
		posts.push({title: decode(title[2]), url: new URL(title[1], BLOG_URL).href, date: date[1], description: '', reading_time: reading});
	}
	if (!posts.length) throw new Error('no posts found on the blog');
	return posts.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

// ───────────────────────────── GitHub stats ─────────────────────────────
async function graphql<T>(query: string, variables: Record<string, unknown>, attempt = 1): Promise<T> {
	if (!token) throw new Error('GraphQL needs GITHUB_TOKEN');
	const res = await fetch('https://api.github.com/graphql', {
		method: 'POST',
		headers: {authorization: `bearer ${token}`, 'content-type': 'application/json'},
		body: JSON.stringify({query, variables}),
		signal: AbortSignal.timeout(60_000),
	});
	if (res.status >= 500 && attempt < 3) {
		await new Promise(r => setTimeout(r, 3000 * attempt));
		return graphql(query, variables, attempt + 1);
	}
	if (!res.ok) throw new Error(`GraphQL: HTTP ${res.status}`);
	const body = await res.json() as {data: T; errors?: {message: string}[]};
	if (body.errors?.length) throw new Error(`GraphQL: ${body.errors.map(e => e.message).join('; ')}`);
	return body.data;
}

type Profile = {user: {
	contributionsCollection: {contributionYears: number[]};
}};
type YearData = {contributionCalendar: {totalContributions: number; weeks: {contributionDays: {date: string; contributionCount: number}[]}[]}};

// The current streak may end yesterday when today has no contributions yet.
function streaks(days: Map<string, number>, today: Date): [number, number] {
	let longest = 0;
	let run = 0;
	for (const d of [...days.keys()].filter(d => d <= iso(today)).sort()) {
		run = days.get(d)! > 0 ? run + 1 : 0;
		longest = Math.max(longest, run);
	}
	let current = 0;
	let d = today;
	if (!days.get(iso(d))) d = addDays(d, -1);
	while ((days.get(iso(d)) ?? 0) > 0) {
		current++;
		d = addDays(d, -1);
	}
	return [current, longest];
}

// Daily public contributions of one calendar year, read from the public
// contribution graph on github.com. Used when no GITHUB_TOKEN is available
// (GraphQL always needs one).
async function scrapeYear(year: number): Promise<Map<string, number>> {
	const url = `https://github.com/users/${LOGIN}/contributions?from=${year}-01-01&to=${year}-12-31`;
	const html = await (await get(url, {headers: {'user-agent': `${LOGIN}-profile`}})).text();
	const ids = new Map<string, string>();
	for (const m of html.matchAll(/<td[^>]*id="(contribution-day-component-\d+-\d+)"[^>]*>/g)) {
		const d = m[0].match(/data-date="([^"]+)"/);
		if (d) ids.set(m[1], d[1]);
	}
	const out = new Map<string, number>();
	for (const m of html.matchAll(/<tool-tip[^>]*for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
		const d = ids.get(m[1]);
		if (!d || !d.startsWith(String(year))) continue;
		const n = m[2].match(/^(\d+) contributions?/);
		out.set(d, n ? Number(n[1]) : 0);
	}
	if (out.size < 300) throw new Error(`contribution graph for ${year} has ${out.size} days`);
	return out;
}

type Contribs = {days: Map<string, number>; all: number; yearTotal: number};

async function contributionsGraphQL(today: Date): Promise<Contribs> {
	const {user: u} = await graphql<Profile>(`query($login: String!) {
  user(login: $login) {
    contributionsCollection { contributionYears }
  }
}`, {login: LOGIN});
	const years = [...u.contributionsCollection.contributionYears].sort();
	const ydata: Record<string, YearData> = {};
	for (let i = 0; i < years.length; i += 4) {
		const query = `query($login: String!) { user(login: $login) {${years.slice(i, i + 4).map(y => `
    y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") {
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }`).join('')}
  } }`;
		Object.assign(ydata, (await graphql<{user: Record<string, YearData>}>(query, {login: LOGIN})).user);
	}
	const days = new Map<string, number>();
	let all = 0;
	for (const y of years) {
		const cal = ydata[`y${y}`].contributionCalendar;
		all += cal.totalContributions;
		for (const w of cal.weeks) for (const day of w.contributionDays) days.set(day.date, day.contributionCount);
	}
	return {days, all, yearTotal: ydata[`y${today.getUTCFullYear()}`]?.contributionCalendar.totalContributions ?? 0};
}

async function contributionsScrape(today: Date, createdYear: number): Promise<Contribs> {
	const days = new Map<string, number>();
	let all = 0;
	let yearTotal = 0;
	for (let y = createdYear; y <= today.getUTCFullYear(); y++) {
		const m = await scrapeYear(y);
		for (const [d, c] of m) {
			days.set(d, c);
			all += c;
			if (y === today.getUTCFullYear()) yearTotal += c;
		}
	}
	return {days, all, yearTotal};
}

async function fetchGitHub(today: Date, repos: Repo[]): Promise<{github: GitHubStats; calendar: Calendar}> {
	const u = await github<{created_at: string; followers: number; public_repos: number}>(`users/${LOGIN}`);
	let c: Contribs | undefined;
	if (token) {
		try {
			c = await contributionsGraphQL(today);
		} catch (err) {
			warn('graphql', `${(err as Error).message}; reading the public contribution graph instead`);
		}
	}
	c ??= await contributionsScrape(today, new Date(u.created_at).getUTCFullYear());
	const [prs, merged] = await Promise.all([
		github<{total_count: number}>(`search/issues?q=${encodeURIComponent(`author:${LOGIN} type:pr`)}&per_page=1`),
		github<{total_count: number}>(`search/issues?q=${encodeURIComponent(`author:${LOGIN} type:pr is:merged`)}&per_page=1`),
	]);
	const [current, longest] = streaks(c.days, today);
	// Last 53 weeks, starting on a Sunday like GitHub's own graph.
	let start = addDays(today, -52 * 7);
	start = addDays(start, -start.getUTCDay());
	const calendar: Calendar = [];
	for (let d = start; d <= today; d = addDays(d, 1)) calendar.push([iso(d), c.days.get(iso(d)) ?? 0]);

	// Languages by bytes of code across his own public, non-fork repos.
	const langs = new Map<string, number>();
	for (const r of repos.filter(r => !r.fork && !r.private)) {
		const l = await github<Record<string, number>>(`repos/${LOGIN}/${r.name}/languages`);
		for (const [k, v] of Object.entries(l)) langs.set(k, (langs.get(k) ?? 0) + v);
	}
	return {
		calendar,
		github: {
			created_at: u.created_at,
			followers: u.followers,
			public_repos: u.public_repos,
			own_repos: repos.filter(r => !r.fork).length,
			forks: repos.filter(r => r.fork).length,
			prs: prs.total_count,
			prs_merged: merged.total_count,
			year: today.getUTCFullYear(),
			contributions_year: c.yearTotal,
			contributions_all: c.all,
			streak_current: current,
			streak_longest: longest,
			languages: Object.fromEntries([...langs].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
		},
	};
}

async function fetchStars(repos: Repo[]): Promise<number> {
	return repos.filter(r => !r.fork && !r.archived && !r.private).reduce((a, r) => a + r.stargazers_count, 0);
}

// Counts open issues or non-draft PRs across his public, non-archived repos,
// leaving out bots (snyk-bot opens most of the open PRs on his forks) and
// automated "[Snyk]" upgrade PRs, like the original leaves out bots and
// release PRs.
async function fetchCount(kind: 'issue' | 'pr'): Promise<Count> {
	const base = [`user:${LOGIN}`, 'is:public', 'archived:false', 'is:open', `is:${kind}`, ...(kind === 'pr' ? ['draft:false'] : [])];
	const items: {title: string; user: {login: string; type: string}}[] = [];
	for (let page = 1; page <= 10; page++) {
		const res = await github<{total_count: number; items: typeof items}>(`search/issues?q=${encodeURIComponent(base.join(' '))}&per_page=100&page=${page}`);
		items.push(...res.items);
		if (items.length >= res.total_count || res.items.length < 100) break;
	}
	const kept = items.filter(i => i.user.type !== 'Bot' && i.user.login !== 'snyk-bot' && !(kind === 'pr' && /^\[snyk\]/i.test(i.title)));
	return {count: kept.length, query: base.join(' ')};
}

async function main() {
	await mkdir('data', {recursive: true});
	const previous: Partial<Snapshot> = JSON.parse(await readFile('data/snapshot.json', 'utf8').catch(() => '{}'));
	async function attempt<T>(name: string, fn: () => Promise<T>, fallback: T): Promise<T> {
		try {
			return await fn();
		} catch (err) {
			warn(`${name} fetch failed`, `keeping the last value: ${(err as Error).message}`);
			return fallback;
		}
	}

	const repos = await attempt('repos', listRepos, [] as Repo[]);
	const projects = repos.length
		? await attempt('projects', () => fetchProjects(repos), previous.projects ?? [])
		: previous.projects ?? [];
	const posts = await attempt('blog posts', fetchPosts, previous.posts ?? []);
	const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
	const gh = repos.length ? await attempt('github', () => fetchGitHub(today, repos), null) : null;
	const snapshot: Snapshot = {
		intro: '',
		projects,
		posts,
		mau: null,
		stars: repos.length ? await attempt('stars', () => fetchStars(repos), previous.stars ?? null) : previous.stars ?? null,
		issues: await attempt('issues', () => fetchCount('issue'), previous.issues ?? null),
		prs: await attempt('prs', () => fetchCount('pr'), previous.prs ?? null),
		github: gh?.github ?? previous.github ?? null,
	};
	if (!snapshot.projects.length) throw new Error('no projects to render');
	await attempt('logos', () => fetchLogos(snapshot.projects), undefined);

	await writeFile('data/snapshot.json', `${JSON.stringify(snapshot, null, '\t')}\n`);
	if (gh) await writeFile('data/calendar.json', `${JSON.stringify(gh.calendar)}\n`);

	if (!gh) {
		const cal: Calendar | null = JSON.parse(await readFile('data/calendar.json', 'utf8').catch(() => 'null'));
		const last = cal?.at(-1)?.[0];
		if (!last || (today.getTime() - Date.parse(`${last}T00:00:00Z`)) / 864e5 > 7) {
			process.exitCode = 1;
			console.error(`error: GitHub stats have not refreshed since ${last ?? 'ever'}`);
		}
	}
	console.log(
		`projects ${snapshot.projects.length} · posts ${snapshot.posts.length} · stars ${snapshot.stars} · issues ${snapshot.issues?.count} · prs ${snapshot.prs?.count} · ` +
		`contributions ${snapshot.github?.contributions_year}/${snapshot.github?.contributions_all} · ` +
		`streak ${snapshot.github?.streak_current}/${snapshot.github?.streak_longest}`,
	);
}

if (import.meta.main) await main();
