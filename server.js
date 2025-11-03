const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs').promises;
const path = require('path');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// Paths to JSON files
const DATA_FILE = path.join(__dirname, 'medicines.json');
const USERS_FILE = path.join(__dirname, 'users.json');

// Secret key for JWT (change this to something unique!)
const JWT_SECRET = 'your-secret-key-change-this-to-something-random';

// ============================================
// EMAIL CONFIGURATION
// ============================================

const EMAIL_CONFIG = {
    user: 'cabbooking1695@gmail.com',
    pass: 'bytk umop pozo saon',
    recipientEmail: 'kaurrabkirat@gmail.com'
};

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: EMAIL_CONFIG.user,
        pass: EMAIL_CONFIG.pass
    }
});

transporter.verify((error, success) => {
    if (error) {
        console.log('❌ Email setup error:', error.message);
    } else {
        console.log('✅ Email server is ready to send emails');
    }
});

// ============================================
// HELPER FUNCTIONS
// ============================================

async function loadMedicines() {
    try {
        const data = await fs.readFile(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

async function saveMedicines(medicines) {
    try {
        await fs.writeFile(DATA_FILE, JSON.stringify(medicines, null, 2));
        return true;
    } catch (error) {
        console.error('Error saving medicines:', error);
        return false;
    }
}

async function loadUsers() {
    try {
        const data = await fs.readFile(USERS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

async function saveUsers(users) {
    try {
        await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2));
        return true;
    } catch (error) {
        console.error('Error saving users:', error);
        return false;
    }
}

// Middleware to verify JWT token
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ success: false, message: 'Invalid token.' });
        }
        req.user = user;
        next();
    });
}

async function sendEmailReminder(medicine, userEmail) {
    const mailOptions = {
        from: EMAIL_CONFIG.user,
        to: userEmail,
        subject: '💊 Medicine Reminder - Time to take your medicine!',
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; background: #f8fafc; border-radius: 10px;">
                <h2 style="color: #2563eb;">⏰ Medicine Reminder</h2>
                <p style="font-size: 16px;">It's time to take your medicine:</p>
                
                <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <h3 style="color: #1e293b; margin: 0 0 15px 0;">${medicine.name}</h3>
                    <p style="margin: 5px 0;"><strong>💊 Dosage:</strong> ${medicine.dosage}</p>
                    <p style="margin: 5px 0;"><strong>⏰ Time:</strong> ${medicine.time}</p>
                    <p style="margin: 5px 0;"><strong>📋 Frequency:</strong> ${medicine.frequency}</p>
                    ${medicine.notes ? `<p style="margin: 5px 0;"><strong>📝 Notes:</strong> ${medicine.notes}</p>` : ''}
                </div>
                
                <p style="color: #64748b; font-size: 14px;">
                    Don't forget to mark it as taken in your Medicine Reminder app!
                </p>
            </div>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log('📧 Email reminder sent for:', medicine.name, 'to:', userEmail);
        return true;
    } catch (error) {
        console.error('❌ Failed to send email:', error.message);
        return false;
    }
}

// ============================================
// AUTOMATIC REMINDER CHECKER
// ============================================

cron.schedule('* * * * *', async () => {
    const medicines = await loadMedicines();
    const users = await loadUsers();
    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = now.toDateString();

    medicines.forEach(async (medicine) => {
        if (medicine.time === currentTime && !medicine.taken) {
            const lastReminder = medicine.lastReminderSent ? new Date(medicine.lastReminderSent).toDateString() : null;
            
            if (lastReminder !== today) {
                const user = users.find(u => u.id === medicine.userId);
                if (user) {
                    const sent = await sendEmailReminder(medicine, user.email);
                    
                    if (sent) {
                        medicine.lastReminderSent = now.toISOString();
                        await saveMedicines(medicines);
                    }
                }
            }
        }
    });
});

console.log('🔔 Automatic reminder checker is running (checks every minute)');

// ============================================
// AUTHENTICATION ENDPOINTS
// ============================================

// Register new user
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password } = req.body;
        
        if (!name || !email || !password) {
            return res.status(400).json({ success: false, message: 'All fields are required' });
        }

        const users = await loadUsers();
        
        // Check if user already exists
        if (users.find(u => u.email === email)) {
            return res.status(400).json({ success: false, message: 'User already exists' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);
        
        const newUser = {
            id: Date.now(),
            name,
            email,
            password: hashedPassword,
            createdAt: new Date().toISOString()
        };

        users.push(newUser);
        await saveUsers(users);

        // Generate token
        const token = jwt.sign({ id: newUser.id, email: newUser.email }, JWT_SECRET, { expiresIn: '7d' });

        console.log('✅ User registered:', email);
        res.json({ 
            success: true, 
            message: 'User registered successfully',
            token,
            user: { id: newUser.id, name: newUser.name, email: newUser.email }
        });
    } catch (error) {
        console.error('❌ Error registering user:', error);
        res.status(500).json({ success: false, message: 'Registration failed' });
    }
});

// Login user
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password required' });
        }

        const users = await loadUsers();
        const user = users.find(u => u.email === email);

        if (!user) {
            return res.status(400).json({ success: false, message: 'Invalid credentials' });
        }

        // Check password
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(400).json({ success: false, message: 'Invalid credentials' });
        }

        // Generate token
        const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

        console.log('✅ User logged in:', email);
        res.json({ 
            success: true, 
            message: 'Login successful',
            token,
            user: { id: user.id, name: user.name, email: user.email }
        });
    } catch (error) {
        console.error('❌ Error logging in:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

// Get current user info
app.get('/api/auth/me', authenticateToken, async (req, res) => {
    try {
        const users = await loadUsers();
        const user = users.find(u => u.id === req.user.id);
        
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({ 
            success: true, 
            user: { id: user.id, name: user.name, email: user.email }
        });
    } catch (error) {
        console.error('❌ Error fetching user:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch user' });
    }
});

// ============================================
// MEDICINE ENDPOINTS (Now with authentication)
// ============================================

// Get all medicines for logged-in user
app.get('/api/medicines', authenticateToken, async (req, res) => {
    try {
        const medicines = await loadMedicines();
        const userMedicines = medicines.filter(m => m.userId === req.user.id);
        console.log('📋 Fetched', userMedicines.length, 'medicines for user:', req.user.email);
        res.json({ success: true, data: userMedicines });
    } catch (error) {
        console.error('❌ Error fetching medicines:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch medicines' });
    }
});

// Add new medicine
app.post('/api/medicines', authenticateToken, async (req, res) => {
    try {
        const medicines = await loadMedicines();
        
        const newMedicine = {
            id: Date.now(),
            userId: req.user.id,
            ...req.body,
            taken: false,
            lastTaken: null,
            lastReminderSent: null,
            createdAt: new Date().toISOString()
        };
        
        medicines.push(newMedicine);
        await saveMedicines(medicines);
        
        console.log('✅ Medicine added for user:', req.user.email);
        res.json({ success: true, data: newMedicine });
    } catch (error) {
        console.error('❌ Error adding medicine:', error);
        res.status(500).json({ success: false, message: 'Failed to add medicine' });
    }
});

// Delete medicine
app.delete('/api/medicines/:id', authenticateToken, async (req, res) => {
    try {
        const medicines = await loadMedicines();
        const id = parseInt(req.params.id);
        
        const medicine = medicines.find(m => m.id === id && m.userId === req.user.id);
        
        if (!medicine) {
            return res.status(404).json({ success: false, message: 'Medicine not found' });
        }
        
        const filteredMedicines = medicines.filter(m => m.id !== id);
        await saveMedicines(filteredMedicines);
        
        console.log('🗑️ Medicine deleted for user:', req.user.email);
        res.json({ success: true, message: 'Medicine deleted' });
    } catch (error) {
        console.error('❌ Error deleting medicine:', error);
        res.status(500).json({ success: false, message: 'Failed to delete medicine' });
    }
});

// Mark medicine as taken
app.post('/api/medicines/:id/take', authenticateToken, async (req, res) => {
    try {
        const medicines = await loadMedicines();
        const id = parseInt(req.params.id);
        
        const medicine = medicines.find(m => m.id === id && m.userId === req.user.id);
        
        if (medicine) {
            medicine.taken = true;
            medicine.lastTaken = new Date().toISOString();
            await saveMedicines(medicines);
            
            console.log('💊 Medicine marked as taken for user:', req.user.email);
            res.json({ success: true, data: medicine });
        } else {
            res.status(404).json({ success: false, message: 'Medicine not found' });
        }
    } catch (error) {
        console.error('❌ Error updating medicine:', error);
        res.status(500).json({ success: false, message: 'Failed to update medicine' });
    }
});

// Emergency SOS
app.post('/api/emergency', authenticateToken, async (req, res) => {
    console.log('🚨 EMERGENCY ALERT from user:', req.user.email);
    
    const emergencyMail = {
        from: EMAIL_CONFIG.user,
        to: EMAIL_CONFIG.recipientEmail,
        subject: '🚨 EMERGENCY ALERT - Medicine Reminder App',
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; background: #fee2e2; border-radius: 10px;">
                <h2 style="color: #dc2626;">🚨 EMERGENCY ALERT</h2>
                <p style="font-size: 16px;">An emergency SOS has been triggered.</p>
                <p><strong>User:</strong> ${req.user.email}</p>
                <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
            </div>
        `
    };
    
    try {
        await transporter.sendMail(emergencyMail);
        console.log('📧 Emergency email sent!');
        res.json({ success: true, message: 'Emergency alert sent via email' });
    } catch (error) {
        console.error('❌ Failed to send emergency email:', error.message);
        res.json({ success: true, message: 'Emergency alert logged (email failed)' });
    }
});

// Test email
app.get('/api/test-email', async (req, res) => {
    const testMail = {
        from: EMAIL_CONFIG.user,
        to: EMAIL_CONFIG.recipientEmail,
        subject: '✅ Test Email - Medicine Reminder App',
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px;">
                <h2>✅ Email Setup Successful!</h2>
                <p>Your Medicine Reminder app can now send email notifications.</p>
                <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
            </div>
        `
    };
    
    try {
        await transporter.sendMail(testMail);
        console.log('📧 Test email sent successfully!');
        res.json({ success: true, message: 'Test email sent! Check your inbox.' });
    } catch (error) {
        console.error('❌ Failed to send test email:', error.message);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to send test email', 
            error: error.message 
        });
    }
});

// Start server
app.listen(PORT, () => {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('✅ Backend Server is Running!');
    console.log(`📍 URL: http://localhost:${PORT}`);
    console.log('💾 Storage: JSON Files');
    console.log('📧 Email: Reminders enabled');
    console.log('🔐 Authentication: Enabled');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
});
