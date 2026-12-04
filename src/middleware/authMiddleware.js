const jwt = require('jsonwebtoken');

const protect = (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            if (!decoded.id || decoded.purpose) {
                return res.status(401).json({ message: 'Not authorized, token failed' });
            }
            
            req.user = decoded; // Attach { id, role } to request
            next();
        } catch (error) {
            res.status(401).json({ message: 'Not authorized, token failed' });
        }
    } else {
        res.status(401).json({ message: 'Not authorized, no token' });
    }
};

// Example Role-based authorization middleware
const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ message: `User role ${req.user.role} is not authorized` });
        }
        next();
    };
};

const protectAdmin = (req, res, next) => {
    try {
        const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
        const admin = jwt.verify(token, process.env.JWT_SECRET);
        if (!admin.id || admin.role !== 'admin' || admin.purpose !== 'admin_session') {
            return res.status(403).json({ message: 'Admin access required' });
        }
        req.user = admin;
        next();
    } catch {
        res.status(401).json({ message: 'Not authorized, token failed' });
    }
};

module.exports = { protect, authorize, protectAdmin };
