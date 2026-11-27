# Google Meet add-on setup

The add-on puts a **Snap Vanish** panel in Meet's side panel. Meet add-ons can't change your camera video, so the vanish effect itself still needs the [extension](../README.md#install).

Before you start: a **Google Workspace** account (Google's docs describe add-ons for Workspace and don't say whether personal Gmail accounts work), and this repo on GitHub with **Pages turned on** (see the main walkthrough).

## 1. Create the Google Cloud project
1. Go to [console.cloud.google.com](https://console.cloud.google.com) → project picker → **New project**, named `Snap Vanish`.
2. On the project **Dashboard**, copy the **Project number** (digits only, not the project ID).

## 2. Turn on the APIs
In **APIs & Services → Library**, enable:
- **Google Workspace Marketplace SDK** (the SDK, not the "Marketplace API")
- **Google Workspace add-ons API**

## 3. Put your details into the files
1. `meet-addon/sidepanel.html`: replace `PASTE_YOUR_PROJECT_NUMBER` with your project number.
2. `meet-addon/deployment.json`: replace every `YOUR-GITHUB-USERNAME` with your GitHub username.
3. Commit and push. Pages serves the side panel at
   `https://YOUR-GITHUB-USERNAME.github.io/snap-vanish/meet-addon/sidepanel.html`.

## 4. Configure the Marketplace SDK
1. Go to **APIs & Services → Google Workspace Marketplace SDK → App Configuration**.
2. Set **App visibility** to **Private**.
3. Under **App integration**, choose **Google Workspace add-on**, then **Deploy using cloud deployment resource**.
4. Fill in the required developer details and click **Save**.

## 5. Create and install the deployment
1. Go to **HTTP deployments → Create new deployment**, with deployment ID `snap-vanish`.
2. Paste the contents of `meet-addon/deployment.json` and click **Submit**.
3. Click **Install** next to the deployment. It installs for your signed-in account, with no Google review.

## 6. Open it in Meet
Join a meeting at meet.google.com → **Activities** (bottom right) → **Snap Vanish**. The panel shows "Connected to meeting …".

Notes:
- **Updates:** push to GitHub and the panel picks up changes on reload. If you change `deployment.json`, edit the deployment in step 5.
- **Sharing it more widely:** publishing to your organization or the public Marketplace goes through **Store listing** in the Marketplace SDK. Public listings are reviewed by Google.
- **Source:** these steps follow Google's [Meet add-ons docs](https://developers.google.com/workspace/meet/add-ons/guides/overview) as of November 2026. Menu names can change.
