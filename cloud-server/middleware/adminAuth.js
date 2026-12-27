
function adminAuth(req, res, next) {

    const auth = req.headers.authorization || "";

    const token = auth.startsWith("Bearer ")
        ? auth.slice(7)
        : "";

    if (
        !process.env.ADMIN_TOKEN ||
        token !== process.env.ADMIN_TOKEN
    ) {
        return res.status(403).json({
            error: "Admin access denied"
        });
    }

    next();
}

module.exports = adminAuth;
