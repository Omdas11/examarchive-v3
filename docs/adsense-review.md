# ExamArchive review before applying for AdSense

## Review on a preview deployment

- Open Home and Browse while logged out. Follow a paper, view the PDF and download it through the existing security check. Uploading a file via Google Forms still requires a Google account.
- Check the HTML head for `google-adsense-account`. Match its publisher ID to the DIRECT entry at `/ads.txt`. Confirm the **Meta tag** or **Ads.txt snippet** verification method in AdSense before switching from code verification. See [Google’s connection instructions](https://support.google.com/adsense/answer/7584263).
- The branch intentionally serves no ads. Check the Network panel before and after accepting analytics, including a client-side navigation to a download page. There should be no adsbygoogle loader. Keep Auto ads off. If adding manual units later, start with reviewed original articles, away from navigation and PDF controls. Handle advertising consent separately, including a Google-certified CMP where required. Do not reuse an analytics choice for advertising.
- Check each guide from the sitemap and the homepage. Verify the department, examples and links. Check the paper breakdown against a scan, including a paper with optional questions. An admin approval badge covers the archived paper only.
- Confirm that corrections and removal requests reach the team inbox. Review the submission form for fields covering sources and permissions. The form is external to this repository.

## Private rights register

Run this read-only query on an authorised D1 snapshot and export the result to a **private** register. On later runs, join by paper ID and review changed files or source details. Preserve earlier decisions and evidence. Keep the register and any correspondence outside this repository and the public site.

```sql
SELECT id, file_id, course_code, paper_name, year, source_name, source_url,
       'unreviewed' AS rights_status, NULL AS rights_holder,
       NULL AS permission_scope, NULL AS evidence_reference,
       NULL AS reviewer, NULL AS reviewed_on, NULL AS next_review
FROM papers
WHERE approved = 1
ORDER BY (NULLIF(TRIM(source_name), '') IS NOT NULL), course_code, year;
```

Start with missing sources and third-party copies. Record the basis for public hosting and whether it allows monetisation. An upload, a credit, or an authenticity check alone does not establish rights. Flag unresolved items for editorial review and withhold material that cannot be distributed. When removing a paper, check its PDF, recommendations on other pages, cached copies and sitemap as well. Check notes, syllabi and other external material separately.

Check the actual AdSense decision and crawler errors in the account. This checklist neither submits the site nor confirms approval.
