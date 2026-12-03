# Before you start: "Who Deleted Prod?"

**A primer for players.** No spoilers, no commands. This is the background an engineer on the team
would already have on day one: what the systems are, how the cloud pieces fit together, and how a
responder thinks during an incident. Read it once before you open the evidence. Everything here is
general knowledge; nothing here tells you where an answer is.

---

## 1. What "prod" means, and why it matters so much

Most companies run the same software in several **environments**:

| Environment | What it is for | Who it hurts if it breaks |
|---|---|---|
| **dev** | engineers' playground | nobody |
| **staging** | a rehearsal copy of production, with fake or masked data | the team's schedule |
| **prod** (production) | the real system, with real customers and real data | customers, the company, sometimes regulators |

"Prod" is short for production: the systems customers actually use and the data that is actually
theirs. Staging and prod often look almost identical: same bucket names with a different prefix,
same roles, same scripts. That similarity is useful, and it is also how people make mistakes.

**Why "who deleted prod" is never a simple question:** data can disappear because a person deleted
it, because an automated job did, because a configuration told the platform to remove it, or because
an attacker did any of those. Your job is to find out *what actually happened*, not who looks guilty.

---

## 2. How a responder thinks

1. **Evidence over opinions.** The incident channel will have theories (an insider, a leaked key,
   "AWS broke"). Treat each one as a hypothesis to confirm or rule out in the logs. Ruling one out
   is real progress.
2. **Build a timeline.** Every finding gets a time, in **one** clock (use UTC). Most mistakes in
   incident work are clock mistakes.
3. **Pivot on identifiers.** An IP address, an access key id, a request id, an instance id or a user
   agent lets you jump from one log to another. When you find one, ask "where else does this
   appear?"
4. **Separate attempts from effects.** A request that was blocked, refused or failed is a fact about
   intent, not about damage. Know which log lines record success.
5. **Know what each source can and cannot see.** A proxy log sees HTTP requests; an audit trail sees
   API calls; flow logs see packets' addresses but never their content. A missing line in one source
   is not proof that nothing happened.
6. **Don't change the evidence.** In a real incident you would copy logs before analysing them and
   never "fix" things until they are documented. Here the pack is read-only; the habit still
   matters.
7. **Write down what you ruled out.** A good incident report says what did *not* happen, too.

The six stages follow the classic shape of a breach investigation: **initial access → credential
theft → attribution → data access (what was taken) → impact (what destroyed the data) → root cause
(why it was allowed)**.

---

## 3. The cloud pieces you will meet

The case runs on Amazon Web services (AWS). You do not need an AWS account or prior AWS experience.

### Accounts, regions and services
An **AWS account** is a container for resources (here one account, `111122223333`). Resources live
in a **region** (`us-east-1`). Each AWS product is a **service**: EC2 (virtual machines), S3
(storage), IAM (permissions), CloudTrail (audit log) and so on.

### EC2: the servers
An **EC2 instance** is a virtual machine. Each has an **instance id** (`i-…`), a **private IP**
inside the company network (the VPC) and possibly a **public IP** on the internet.

### IAM: who may do what
- An **IAM user** is a long-lived identity (a person or a CI system). It can have **access keys**
  that start with `AKIA…` and stay valid until someone disables them.
- An **IAM role** is an identity that is *borrowed*, not owned. Services, instances and people
  "assume" a role and get **temporary credentials**: an access key id starting with `ASIA…`, a
  secret and a session token, valid for a few hours and rotated automatically.
- A **policy** is a JSON document listing **statements**. Each statement has an `Effect` (`Allow` or
  `Deny`), the `Action`s it covers (for example `s3:GetObject`) and the `Resource`s it applies to
  (for example one bucket). Wildcards (`*`) match many actions or resources at once.
- **How a request is judged:** by default everything is denied; a request is allowed only if some
  `Allow` statement matches it, and an explicit `Deny` that matches always wins.
- **Least privilege:** give each identity only what it needs, and nothing more.

### Instance roles and the metadata service
A program running on an EC2 instance needs credentials to call AWS. Instead of storing keys on disk,
the instance gets an **instance role**, and the program asks the **instance metadata service
(IMDS)** for the role's temporary credentials. IMDS lives at a special link-local address,
`169.254.169.254`, reachable **only from inside the instance**.

That last point is the whole security model: "only the instance can ask". So anything that can make
the instance send a request *on someone else's behalf* is dangerous.

### SSRF: making a server fetch things for you
**Server-side request forgery (SSRF)** is when an attacker tricks a server into making an HTTP
request to an address the attacker chooses. A proxy, a URL-preview feature or a misconfigured route
can do it. If the server can reach internal-only addresses (like the metadata service), the attacker
can reach them too, through the server. AWS's answer was **IMDSv2**, which requires a session token
obtained with a `PUT` first; **IMDSv1** answers a plain `GET`.

### WAF and reverse proxy
A **reverse proxy** (here nginx) sits in front of applications, receives every request from the
internet and forwards it to an **upstream** (the application behind it). A **WAF** (web application
firewall, here ModSecurity) inspects requests and can block them. A WAF is only as good as its rules,
and a proxy forwards to wherever its configuration tells it to.

### S3: the storage
**S3** stores **objects** (files) in **buckets**. An object is identified by bucket + **key** (its
path-like name). Without **versioning**, an object that is removed or overwritten is gone for good;
with versioning, older versions are kept. In this case, versioning was never on.

---

## 4. The logs, in one paragraph each

- **WAF / nginx access log:** one line per HTTP request through the proxy: client IP, time, request,
  status, bytes, user agent and where it was forwarded. Its clock is **US Eastern (UTC-05:00)**.
- **CloudTrail:** AWS's audit trail. One record per API call: *when* (`eventTime`, UTC), *what*
  (`eventName`), *who* (`userIdentity`: the user or role and the access key used), *from where*
  (`sourceIPAddress`), *with what* (`userAgent`), and whether it failed (`errorCode`).
- **S3 server access logs:** the bucket's own record of requests: operation, object key, status,
  bytes, requester. A second, independent view of the same storage.
- **VPC flow logs:** which addresses talked to which, on which ports, how many bytes: no URLs, no
  content. Good for "did this machine talk to the internet, and how much?".
- **IAM and EC2 snapshots:** how roles, policies and instances are configured *now* (at export time).
- **GuardDuty:** AWS's threat-detection service. Its findings are alerts, not logs, and alerts can be
  filtered or archived by rules people wrote.
- **Change tickets and chat:** what people *said* and *planned*. Valuable context, never proof.

---

## 5. Time zones: the trap that catches everyone

- AWS logs (CloudTrail, S3 access logs, GuardDuty) are in **UTC**.
- The WAF logs **New York time, UTC-05:00** in November. Add five hours.
- **Late evening in New York is already the next day in UTC.** Dates change, not only hours.
- Flow logs and Slack use **Unix epoch seconds** (seconds since 1970-01-01 00:00 UTC).
- People in chat and tickets write times in whatever clock they had in mind.

Convert everything to UTC before you compare two events.

---

## 6. Words you will see

| Term | Meaning |
|---|---|
| Blast radius | everything an incident could touch: systems, data, customers |
| IOC (indicator of compromise) | a concrete trace of the attacker: an IP, a key id, a user agent |
| Attribution | deciding *who* performed an action, as opposed to whose credentials were used |
| Exfiltration | copying data out of the company |
| Root cause | the underlying reason it was possible, not the last step that happened |
| Post-mortem | the blameless write-up after an incident: timeline, impact, causes, fixes |

---

## 7. A last piece of advice

Every suspicious call in this case is signed by the company's **own** role. A signature tells you
whose credentials were used; it does not tell you whose hands were on the keyboard. Keep asking
*who*, *from where*, *when* and *did it work*, and let the evidence, not the channel, give the answer.

Good luck, responder.
