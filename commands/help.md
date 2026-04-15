Here's a summary of what I can do and how to interact with me:

---

## 🤖 Coding Agent Help

### 📁 File Operations
| Command | Description |
|---|---|
| `read_file <path>` | Read the contents of a file |
| `write_file <path>` | Write/overwrite content to a file |
| `edit_file <path>` | Replace specific text in a file |

### 💻 Shell & Execution
| Command | Description |
|---|---|
| `bash <command>` | Run a shell command immediately |
| `background_run <command>` | Run a long command in the background |
| `check_background <task_id>` | Check the status of a background task |

### 🧠 Knowledge & Skills
| Command | Description |
|---|---|
| `load_skill <name>` | Load specialized knowledge/skill by name |

### ✅ Task Management
| Command | Description |
|---|---|
| `task_create` | Create a persistent multi-step task |
| `task_list` | List all tracked tasks |
| `task_get <id>` | Get details of a specific task |
| `task_update <id>` | Update task status or dependencies |
| `claim_task <id>` | Claim a task to work on |
| `TodoWrite` | Manage a short in-conversation checklist |

### 👥 Teammates (Autonomous Agents)
| Command | Description |
|---|---|
| `spawn_teammate` | Spawn a persistent autonomous sub-agent |
| `list_teammates` | List all active teammates |
| `send_message <name>` | Send a message to a teammate |
| `broadcast` | Send a message to all teammates |
| `shutdown_request <name>` | Ask a teammate to shut down |
| `read_inbox` | Read messages sent to you |

### 🔍 Subagent Delegation
| Command | Description |
|---|---|
| `task <prompt>` (Explore) | Spawn a read-only exploration subagent |
| `task <prompt>` (general-purpose) | Spawn a general-purpose subagent for isolated work |

### 🔁 Other
| Command | Description |
|---|---|
| `plan_approval` | Approve or reject a teammate's proposed plan |
| `compress` | Manually compress conversation context to save memory |
| `idle` | Enter idle/standby state |

---

### 💡 Tips
- For **multi-step projects**, use `task_create` to track progress across steps.
- For **long-running commands** (builds, tests, installs), prefer `background_run`.
- Use `load_skill` when you need specialized expertise (e.g., a framework or language).
- Use `spawn_teammate` to parallelize work across multiple autonomous agents.
- Just describe what you want in simple natural language — I'll figure out the best approach!

What would you like to work on? 🚀
