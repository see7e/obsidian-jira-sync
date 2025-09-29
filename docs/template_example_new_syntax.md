---
key: <% jira.key %>
assignee: <% jira.assignee %>
summary: <% jira.summary %>
status: <% jira.status %>
deadline: <% jira.duedate %>
link: <% jira.self %>
progress: <% jira.progress %>
tags: []
---

# <% jira.summary %>

## Description
<% jira.section("description") %>

## Comments
<% if jira.comments %>
<% jira.section("comments") %>
<% endif %>

## Attachments
<% if jira.attachmentUrls %>
<% jira.section("attachments") %>
<% endif %>

### Time spent
```timekeep
{"entries":[]}  
```

### Deadline
`INPUT[datePicker:deadline]`

### Status: <% jira.line("status") %>

### Priority: <% jira.inline("priority") %> | Reporter: <% jira.inline("reporter") %>

<!-- Legacy syntax still supported for backward compatibility -->
`jira-sync-section-oldStyle`

### Progress
Progress: <% jira.progress %>%

<% if jira.imageUrl %>
![Issue Image](<% jira.imageUrl %>)
<% endif %>
