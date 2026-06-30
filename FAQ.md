# Q-Service360 - Frequently Asked Questions (FAQ)

## Table of Contents
1. [Getting Started](#getting-started)
2. [Navigation](#navigation)
3. [Contacts Management](#contacts-management)
4. [Chargers & CMC](#chargers--cmc)
5. [CMC Payments](#cmc-payments)
6. [Tickets](#tickets)
7. [Configuration](#configuration)
8. [Troubleshooting](#troubleshooting)

---

## Getting Started

### Q: What is Q-Service360?
**A:** Q-Service360 is an Enterprise Operations Platform for managing EV charger infrastructure, including charger master data, CMC (Comprehensive Maintenance Contract) payments, tickets, and customer contacts.

### Q: How do I log in?
**A:** Go to http://localhost:8000/ and enter your username and password. After login, you'll be taken to the Dashboard.

### Q: What are the different user roles?
**A:** 
- **Admin**: Full access to all features including configuration
- **CMC Manager**: Access to CMC module and payments
- **Viewer**: Read-only access to dashboards
- **WorkWeave User**: Access to project management features

### Q: Where is the main dashboard?
**A:** After login, you'll see the Dashboard with key metrics: Active Chargers, Active CMC contracts, Open Tickets, and Active Projects.

---

## Navigation

### Q: How do I navigate between different sections?
**A:** Use the sidebar on the left:
- Click section names to expand/collapse
- Click page names to navigate
- Use collapse arrow (‹) to minimize sidebar for more screen space

### Q: What sections are available?
**A:**
- **CMC** - Charger Master, Payments, Contracts
- **Tickets** - Ticket management and tracking
- **Admin** - Configuration, Settings, User Management
- **Projects** - Project portfolio management

### Q: How do I go back to the dashboard?
**A:** Click the Q-Service360 logo at the top of the page or select "Dashboard" from the sidebar.

### Q: How do I access the Chatbot?
**A:** Click the blue 💬 button in the bottom-right corner of any page.

---

## Contacts Management

### Q: How do I add a new contact?
**A:**
1. Click **CMC** in sidebar
2. Click **Contacts**
3. Click **+ Add Contact** button
4. Fill in contact details:
   - Customer Name (required)
   - Contact Person
   - Designation
   - Mobile Number
   - Email
   - City & State
   - Customer Type
   - Assigned SPOC
   - Preferred Contact Method
5. Click **Save**

### Q: How do I search for a contact?
**A:**
1. Go to **CMC > Contacts**
2. Use the search box at the top
3. Search by customer name, phone, or email
4. Results update as you type

### Q: How do I edit a contact?
**A:**
1. Go to **CMC > Contacts**
2. Find the contact in the list
3. Click the **Edit** button in the row
4. Update the fields
5. Click **Save**

### Q: How do I delete a contact?
**A:**
1. Go to **CMC > Contacts**
2. Find the contact in the list
3. Click the **Delete** button
4. Confirm the deletion

### Q: What is "Data Completeness"?
**A:** The Data Completeness card shows:
- Total chargers in the system
- How many have contact information
- How many are missing contact data
- Percentage complete

### Q: How do I import missing contacts?
**A:**
1. Go to **CMC > Contacts**
2. Click **Import Missing from Charger Master**
3. Confirm the action
4. The system automatically creates contact stubs for all unique customer names in charger_master that don't have a contact record yet
5. You can then edit these records to add details

---

## Chargers & CMC

### Q: How do I view all chargers?
**A:**
1. Click **CMC** in sidebar
2. Click **Charger Master**
3. You'll see a table with all chargers and their details

### Q: How do I exclude a charger from CMC?
**A:**
1. Go to **CMC > Charger Master**
2. Find the charger in the list
3. Click the **Exclude from CMC** toggle/button
4. Select a reason:
   - Service Ended
   - Contract Terminated
   - Inactive Location
   - Other
5. Add optional notes
6. Click **Save**

### Q: How do I re-activate a charger that was excluded?
**A:**
1. Go to **CMC > Charger Master**
2. Find the excluded charger (may need to show excluded chargers filter)
3. Click the **Include in CMC** toggle/button
4. Confirm the action

### Q: What does "Excluded from CMC" mean?
**A:** When a charger is excluded, it:
- Does NOT appear in CMC Payments list
- Does NOT count in payment summary cards
- Does NOT appear in CMC Dashboard calculations
- But WILL still appear in charger master (if enabled in settings)
- Can be re-activated anytime

### Q: What is CMC status?
**A:** CMC Status shows the contract status:
- **Active** - Contract is valid and in effect
- **Inactive** - Contract is not active
- **In-Setup** - Contract is being configured
- **Discontinued** - Contract has ended

### Q: How do I view charger details?
**A:**
1. Go to **CMC > Charger Master**
2. Click on the charger row
3. View detailed information including:
   - OCPP ID
   - Serial Number
   - Location (Address, City, State)
   - Capacity
   - Warranty Information
   - CMC Status
   - Payment History

---

## CMC Payments

### Q: Where do I find payment information?
**A:**
1. Click **CMC** in sidebar
2. Click **Payments**
3. You'll see all CMC payments with status and amounts

### Q: What do the payment summary cards show?
**A:** Four cards at the top show payment status breakdown:
- **Fully Paid** (Green) - Paid invoices with no pending amount
- **Overdue** (Red) - Payments past due date
- **Pending** (Amber/Yellow) - Payments awaiting receipt
- **Need Followup** (Blue) - Contracts expiring within 30 days (configurable)

### Q: How do I edit a payment?
**A:**
1. Go to **CMC > Payments**
2. Find the payment in the list
3. Click the **Edit** button
4. Update any of these fields:
   - Customer Invoice Number
   - Invoice Amount
   - Received Amount (auto-calculates Pending)
   - CMC Start Date
   - CMC End Date
   - Payment Status
   - Payment Date
   - Payment Mode
   - Payment Reference
   - Remarks
5. Click **Save**

### Q: What is "Pending Amount"?
**A:** Pending Amount = Invoice Amount - Received Amount

It auto-calculates as you edit the amounts. It shows how much is still owed.

### Q: How do I filter payments by status?
**A:**
1. Go to **CMC > Payments**
2. Click on any of the summary cards (Fully Paid, Overdue, Pending, Need Followup)
3. The table filters to show only that status

### Q: What does "Need Followup" mean?
**A:** "Need Followup" shows contracts where warranty or CMC expiration date is within the threshold (default 30 days). You should follow up with the customer for renewal.

### Q: How do I change the "Need Followup" threshold?
**A:**
1. Go to **Admin > Configuration**
2. Find "Need Followup Threshold (days)"
3. Change the value (default is 30)
4. Click **Save**

### Q: What payment modes are available?
**A:** Common payment modes include:
- Bank Transfer
- Check
- Online Payment
- Credit Card
- Digital Wallet
- Other

---

## Tickets

### Q: How do I view all tickets?
**A:**
1. Click **Tickets** in sidebar
2. You'll see a list of all tickets with status, priority, and assignment

### Q: How do I create a new ticket?
**A:**
1. Go to **Tickets**
2. Click **+ Raise Ticket** button
3. Fill in the details:
   - Charger (optional, use search to find)
   - Title (required)
   - Description (required)
   - Priority (Low, Medium, High, Critical)
   - Assigned To (select user)
4. Click **Create Ticket**

### Q: How do I search for a charger when creating a ticket?
**A:**
1. In the Raise Ticket modal
2. Click the Charger search field
3. Start typing the OCPP ID (e.g., "CHARGE-001")
4. Click the matching charger from the dropdown
5. Leave blank if the ticket is general (not charger-specific)

### Q: How do I edit a ticket?
**A:**
1. Go to **Tickets**
2. Find the ticket in the list
3. Click the **Edit** button
4. Update any of these fields:
   - Title
   - Description
   - Priority
   - Status (Open, In Progress, Resolved, Closed)
   - Assigned To
   - Resolution Notes (appears when status is Resolved/Closed)
5. Click **Save**

### Q: What are ticket statuses?
**A:**
- **Open** - New ticket, not started
- **In Progress** - Being worked on
- **Resolved** - Work completed, pending closure
- **Closed** - Ticket closed, no further action

### Q: What are ticket priorities?
**A:**
- **Low** - Can wait, non-critical
- **Medium** - Normal priority
- **High** - Urgent, affects multiple chargers
- **Critical** - System-wide impact, needs immediate action

### Q: How do I add resolution notes?
**A:**
1. Edit the ticket
2. Change status to "Resolved" or "Closed"
3. The "Resolution Notes" field appears
4. Add details about the resolution
5. Click **Save**

### Q: How do I assign a ticket to someone?
**A:**
1. Edit the ticket
2. Click the "Assigned To" dropdown
3. Select the user
4. Click **Save**

### Q: Can I see how long a ticket has been open?
**A:** Yes, when editing a ticket, "Days Open" shows how many days since the ticket was created.

---

## Configuration

### Q: Where is the Configuration page?
**A:**
1. Click **Admin** in sidebar
2. Click **Configuration**
3. (Admin users only)

### Q: What settings can I configure?
**A:**
- **Need Followup Threshold (days)** - Days before expiry to show "Need Followup" (default 30)
- **Show Excluded Chargers** - Include excluded chargers in CMC lists (default off)
- **Auto-Ticket Generation** - Automatically create tickets for critical events (default on)

### Q: How do I change a configuration setting?
**A:**
1. Go to **Admin > Configuration**
2. Find the setting
3. Update the value
4. Click **Save**

### Q: Who can access Configuration?
**A:** Only users with the **Admin** role can view and modify configuration settings.

### Q: What happens if I change a setting?
**A:** Changes take effect immediately. The system updates all calculations and displays based on the new settings.

---

## Troubleshooting

### Q: I forgot my password
**A:** Contact your Administrator to reset your password.

### Q: I can't see a page/feature
**A:** This could be due to:
1. **User Role** - Your role may not have access. Contact Admin.
2. **Feature Disabled** - The feature may be disabled in Configuration. Contact Admin.
3. **Permissions** - Your role permissions may need adjustment. Contact Admin.

### Q: The chatbot says "Service not properly configured"
**A:** The chatbot API is not configured. Use this FAQ instead (click the 💬 button and search the FAQ).

### Q: I'm getting an error when saving
**A:**
1. Check that required fields are filled (marked with *)
2. Check that your input is valid
3. Try refreshing the page (Ctrl+R)
4. Contact support if the error persists

### Q: Data isn't showing up
**A:**
1. Click **Refresh** or press F5
2. Clear browser cache (Ctrl+Shift+Delete)
3. Check your filters/search
4. Contact Administrator if data is still missing

### Q: How do I export data?
**A:** Contact your Administrator. Export functionality can be configured per role.

### Q: Can I undo a deletion?
**A:** Deletions are permanent. Always confirm before deleting important records.

### Q: How do I report a bug?
**A:** Contact your Administrator with:
1. What you were trying to do
2. What happened instead
3. What browser you're using
4. Screenshot if possible

### Q: Who do I contact for help?
**A:** Contact your System Administrator or support team with your question and any error messages you received.

---

## Best Practices

### Q: What's the best way to manage contacts?
**A:**
1. Import missing contacts from charger_master first
2. Review data completeness regularly
3. Keep contact information up-to-date
4. Use consistent naming for customer names

### Q: How should I manage payments?
**A:**
1. Review the Need Followup card regularly
2. Update payment status as money is received
3. Keep payment references documented
4. Follow up on overdue payments

### Q: How should I manage tickets?
**A:**
1. Create tickets for all issues
2. Assign clear, descriptive titles
3. Set appropriate priority levels
4. Update status regularly
5. Close tickets when resolved
6. Add resolution notes for future reference

### Q: How should I exclude chargers?
**A:**
1. Only exclude when service has actually ended
2. Document the reason for exclusion
3. Don't exclude chargers still under warranty
4. Review excluded chargers quarterly

---

## Quick Reference

### Common Tasks

**Add a Contact**
CMC → Contacts → Add Contact → Fill details → Save

**Exclude a Charger**
CMC → Charger Master → Find charger → Exclude toggle → Select reason → Save

**Edit a Payment**
CMC → Payments → Find payment → Edit → Update fields → Save

**Create a Ticket**
Tickets → Raise Ticket → Fill details → Create

**Change Configuration**
Admin → Configuration → Update value → Save

### Keyboard Shortcuts
- **Ctrl+R** - Refresh page
- **Ctrl+Shift+Delete** - Clear cache
- **F12** - Open browser developer tools
- **Ctrl+F** - Find on page

---

**Last Updated:** 2026-06-14

**Questions?** Click the 💬 Chatbot button or contact your Administrator.
