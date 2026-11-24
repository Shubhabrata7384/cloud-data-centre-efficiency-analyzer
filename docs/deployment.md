# AWS EC2 Deployment Guide (Ubuntu LTS)

This guide explains how to deploy the **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** on an Amazon Web Services (AWS) EC2 Ubuntu instance safely and economically for an academic demonstration.

---

## 1. Required AWS Resources & Cost Awareness

> **Important:** Do not launch AWS resources until you have an active AWS account and understand potential billing. Always stop or terminate instances after your academic demonstration to avoid ongoing charges.

| Resource | Recommended Specification | Notes & Cost Considerations |
|---|---|---|
| **Amazon EC2 Instance** | `t3.micro` or `t2.micro` (1–2 vCPU, 1 GB RAM) | Eligible for AWS Free Tier (up to 750 hours/month within the first 12 months on qualifying accounts); outside Free Tier, typically ~\$7.50–\$9.50/month if left running 24/7. |
| **Amazon Machine Image (AMI)** | Ubuntu Server 24.04 LTS (or 22.04 LTS / 26.04 LTS) | Official Canonical Ubuntu LTS image. |
| **EBS Root Volume** | 8–16 GB `gp3` SSD | Covered up to 30 GB under AWS Free Tier; minimal cost outside Free Tier (~\$0.08/GB-month). |
| **Public IPv4 Address** | Auto-assigned Public IPv4 | Note: AWS charges ~\$0.005/hour (~\$3.60/month) for public IPv4 addresses while attached to a running instance. |
| **Security Group** | Virtual firewall rules | Free AWS resource. |
| **SSH Key Pair** | `.pem` private key downloaded once | Free AWS resource; keep private and never commit to Git. |

**SQLite Note:** Because the optional configuration history uses local SQLite (`data/configurations.db`), no paid AWS RDS database instance is required.

---

## 2. Security Group Rules (Least-Privilege Firewall)

Configure the EC2 Security Group inbound rules as follows:

| Type | Protocol | Port Range | Source | Purpose |
|---|---|---|---|---|
| **SSH** | TCP | `22` | `My IP` (your workstation IP) | Secure terminal administration only |
| **Custom TCP** | TCP | `8000` | `0.0.0.0/0` (or university/evaluator IP) | Direct access to FastAPI/Uvicorn dashboard & `/docs` |
| **HTTP** *(optional)* | TCP | `80` | `0.0.0.0/0` | Only needed if placing Nginx in front of port `8000` |

Do **not** open unused database ports (3306, 5432, etc.) or wide-open SSH (`0.0.0.0/0`).

---

## 3. Step-by-Step Deployment Procedure

### Step 1: Launch Ubuntu EC2 Instance (AWS Console)
1. Open **EC2 -> Launch Instance**.
2. Choose **Ubuntu Server LTS** AMI and **t3.micro** (or **t2.micro**).
3. Select or create an SSH key pair (`your-key.pem`).
4. Attach the Security Group configured in Section 2.
5. Launch the instance and note its **Public IPv4 address**.

### Step 2: Connect via SSH from Your Local Ubuntu VM
```bash
chmod 400 ~/Downloads/your-key.pem
ssh -i ~/Downloads/your-key.pem ubuntu@<EC2_PUBLIC_IP>
```

### Step 3: Install System Packages on EC2
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y python3 python3-venv python3-pip git
```

### Step 4: Clone the Repository and Set Up Virtual Environment
```bash
cd /home/ubuntu
git clone https://github.com/<your-username>/<your-repo-name>.git data-centre-efficiency-analyzer
cd data-centre-efficiency-analyzer

python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### Step 5: Configure Environment Variables (`.env`)
Create `.env` from `.env.example` (never commit `.env` to Git):
```bash
cp .env.example .env
nano .env
```

Recommended production settings inside `.env`:
```env
APP_NAME=Cloud-Based Data Centre Power Consumption and Efficiency Analyzer
APP_ENV=production
LOG_LEVEL=info
HOST=0.0.0.0
PORT=8000
ENABLE_HISTORY_DB=true
DATABASE_PATH=data/configurations.db
```

### Step 6: Run a Quick Smoke Test
```bash
source .venv/bin/activate
pytest -v
python run.py
```
Verify locally on the EC2 shell (in another SSH session) or browser:
- `http://<EC2_PUBLIC_IP>:8000/health`
- `http://<EC2_PUBLIC_IP>:8000`
- `http://<EC2_PUBLIC_IP>:8000/docs`

Press `Ctrl+C` once confirmed, then configure persistent startup with `systemd`.

---

## 4. Persistent Startup with `systemd`

A ready-to-use service file is included at [deploy/data-centre-analyzer.service](../deploy/data-centre-analyzer.service).
It runs Uvicorn with `--host 0.0.0.0 --port 8000 --workers 1` (single worker avoids SQLite write-lock contention while serving async FastAPI routes smoothly).

```bash
sudo cp deploy/data-centre-analyzer.service /etc/systemd/system/data-centre-analyzer.service
sudo systemctl daemon-reload
sudo systemctl enable data-centre-analyzer
sudo systemctl start data-centre-analyzer
sudo systemctl status data-centre-analyzer
```

### Optional: Serve on Standard Port 80 via Nginx
If you prefer `http://<EC2_PUBLIC_IP>` without `:8000`, install Nginx and use [deploy/nginx-data-centre-analyzer.conf](../deploy/nginx-data-centre-analyzer.conf):
```bash
sudo apt install -y nginx
sudo cp deploy/nginx-data-centre-analyzer.conf /etc/nginx/sites-available/data-centre-analyzer
sudo ln -sf /etc/nginx/sites-available/data-centre-analyzer /etc/nginx/sites-enabled/data-centre-analyzer
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl restart nginx
```

---

## 5. Verification, Maintenance, and Cost Cleanup

### Verify Live Service
```bash
curl -s http://127.0.0.1:8000/health
```
Expected response:
```json
{
  "status": "healthy",
  "service": "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer",
  "environment": "production",
  "database": "enabled",
  "database_ok": true
}
```

### View Application Logs
```bash
sudo journalctl -u data-centre-analyzer -f
```

### Deploy Updates from GitHub
```bash
cd /home/ubuntu/data-centre-efficiency-analyzer
git pull origin main
source .venv/bin/activate
pip install -r requirements.txt
pytest -v
sudo systemctl restart data-centre-analyzer
```

### Stop or Terminate After Viva / Demo
To prevent unexpected AWS charges after your academic presentation:
- **Stop** the EC2 instance in the AWS Console (keeps EBS disk, stops compute charges; small EBS storage fee still applies).
- **Terminate** the EC2 instance once graded if no longer needed (deletes instance & attached root volume to eliminate ongoing charges).
