// What students did on GitHub, for the Home feed (api/timeline.ts): their newest repositories,
// the latest commits on each, deployments (Vercel, Netlify and GitHub Pages report these to
// GitHub) and each project's live link. Read through GitHub's GraphQL API, 20 users a call, so
// every student with a GitHub username fits in the nightly job's hourly allowance.
//
// Needs a token (GITHUB_TOKEN): the nightly job's own, or `gh auth token` locally. Public data
// only.

export interface GithubActivityRow {
  platform: 'github';
  handle: string;
  kind: 'repo' | 'commit' | 'deploy';
  ref: string;
  at: string;
  title?: string;
  url?: string;
  value_before?: number;
  value_after?: number;
  detail?: Record<string, unknown>;
}

const PER_CALL = 20;
const REPOS = 6;
const COMMITS = 5;

const USER = `
  login
  repositories(first: ${REPOS}, ownerAffiliations: OWNER, isFork: false,
      orderBy: { field: PUSHED_AT, direction: DESC }) {
    nodes {
      name url description homepageUrl createdAt pushedAt stargazerCount
      primaryLanguage { name }
      deployments(last: 1) {
        nodes { databaseId createdAt environment latestStatus { state environmentUrl } }
      }
      defaultBranchRef {
        name
        target {
          ... on Commit {
            history(first: ${COMMITS}, since: $since) {
              totalCount
              nodes {
                oid messageHeadline committedDate url additions deletions
                author { user { login } }
              }
            }
          }
        }
      }
    }
  }`;

/** Logins GitHub accepts (the rest would fail the whole call). */
const VALID = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Turns one user's answer into feed rows. */
function rowsOf(handle: string, user: any, since: number): GithubActivityRow[] {
  const rows: GithubActivityRow[] = [];
  for (const repo of user?.repositories?.nodes ?? []) {
    if (!repo?.name) continue;
    const language = repo.primaryLanguage?.name as string | undefined;
    const live = (repo.homepageUrl as string | null) || undefined;
    const base = {
      ...(language ? { language } : {}),
      ...(repo.description ? { description: String(repo.description).slice(0, 200) } : {}),
      ...(live ? { live } : {}),
      ...(repo.stargazerCount ? { stars: repo.stargazerCount } : {}),
    };
    rows.push({
      platform: 'github',
      handle,
      kind: 'repo',
      ref: repo.name,
      at: new Date(repo.createdAt).toISOString(),
      title: repo.name,
      url: repo.url,
      detail: base,
    });

    const history = repo.defaultBranchRef?.target?.history;
    // Over a thousand commits a month is a copy of a big project (the Linux kernel), not a
    // student's own work: its commits stay out of the feed.
    const copied = (history?.totalCount ?? 0) > 1000;
    for (const commit of copied ? [] : (history?.nodes ?? [])) {
      const author = commit.author?.user?.login as string | undefined;
      // Only the student's own commits (a template's history is someone else's work).
      if (author && author.toLowerCase() !== handle.toLowerCase()) continue;
      if (Date.parse(commit.committedDate) < since) continue;
      rows.push({
        platform: 'github',
        handle,
        kind: 'commit',
        ref: String(commit.oid),
        at: new Date(commit.committedDate).toISOString(),
        title: repo.name,
        url: commit.url,
        detail: {
          ...base,
          message: String(commit.messageHeadline ?? '').slice(0, 160),
          branch: repo.defaultBranchRef?.name,
          additions: commit.additions,
          deletions: commit.deletions,
          repoUrl: repo.url,
        },
      });
    }

    const deployment = repo.deployments?.nodes?.[0];
    if (deployment?.createdAt) {
      const state = deployment.latestStatus?.state as string | undefined;
      rows.push({
        platform: 'github',
        handle,
        kind: 'deploy',
        ref: `${repo.name}:${deployment.databaseId ?? deployment.createdAt}`,
        at: new Date(deployment.createdAt).toISOString(),
        title: repo.name,
        url: deployment.latestStatus?.environmentUrl || live || repo.url,
        detail: {
          ...base,
          environment: deployment.environment,
          ...(state ? { state: state.toLowerCase() } : {}),
          repoUrl: repo.url,
        },
      });
    }
  }
  return rows;
}

/**
 * Activity for these GitHub usernames, `onRows` called as each call returns. Stops early (and
 * says so) when GitHub's rate limit is reached.
 */
export async function githubActivity(
  handles: string[],
  token: string,
  onRows: (rows: GithubActivityRow[]) => Promise<void>,
  { days = 30 }: { days?: number } = {}
): Promise<{ users: number; rows: number; limited: boolean }> {
  const since = Date.now() - days * 86_400_000;
  const list = handles.filter((handle) => VALID.test(handle));
  let users = 0;
  let total = 0;
  for (let start = 0; start < list.length; start += PER_CALL) {
    const batch = list.slice(start, start + PER_CALL);
    const query = `query($since: GitTimestamp!) {
      ${batch.map((handle, index) => `u${index}: user(login: ${JSON.stringify(handle)}) { ${USER} }`).join('\n')}
      rateLimit { remaining resetAt }
    }`;
    let body: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      // A dropped connection is retried like a slow answer; it must not end the whole run.
      const response = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'sunstone-vertex-sync',
        },
        body: JSON.stringify({ query, variables: { since: new Date(since).toISOString() } }),
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null);
      if (!response) {
        await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
        continue;
      }
      if (response.status === 403 || response.status === 429) {
        console.log('GitHub rate limit reached: no more GitHub activity this run.');
        return { users, rows: total, limited: true };
      }
      if (response.ok) {
        // So is an empty or cut-off answer (GitHub sends one now and then, with a 200).
        body = await response.json().catch(() => null);
        if (body) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
    }
    if (!body) continue;
    // A username that no longer exists comes back as null with an error; the rest still count.
    const rows = batch.flatMap((handle, index) => {
      const user = body.data?.[`u${index}`];
      if (!user) return [];
      users += 1;
      return rowsOf(handle, user, since);
    });
    total += rows.length;
    if (rows.length) await onRows(rows);
    if (body.data?.rateLimit?.remaining != null && body.data.rateLimit.remaining < 20) {
      console.log('GitHub rate limit nearly used: stopping GitHub activity for this run.');
      return { users, rows: total, limited: true };
    }
  }
  return { users, rows: total, limited: false };
}
