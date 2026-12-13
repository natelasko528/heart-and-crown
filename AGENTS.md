# Hearth & Crown releases

Publish every game release to both GitHub and Vercel.

1. Test the release and push its source and required assets to `main` in `natelasko528/heart-and-crown`. Preserve any intervening commits.
2. Verify that Vercel serves the same release at https://heart-and-crown.vercel.app/. If Git integration starts a deployment, wait for it. Otherwise deploy the tested build to the existing `heart-and-crown` project.
3. Check both `?view=2d` and `?view=3d`, then report the GitHub commit and the live URL. If either destination fails, state which one still needs attention.
