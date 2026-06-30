import os
import json
import re
from pathlib import Path
try:
    from openai import OpenAI
except ImportError:
    OpenAI = None

# Initialize API client
_client = None
_api_config = None

def _get_api_config():
    """Detect and return API configuration based on environment variables."""
    global _api_config
    if _api_config:
        return _api_config

    api_type = os.environ.get('LLM_API_TYPE', 'openai').lower()

    if api_type == 'openai-compatible':
        # OpenAI-compatible API (OpenRouter, LM Studio, etc.)
        base_url = os.environ.get('LLM_BASE_URL', 'https://api.openai.com/v1')
        api_key = os.environ.get('LLM_API_KEY', os.environ.get('OPENAI_API_KEY'))
        model = os.environ.get('LLM_MODEL', 'gpt-4o-mini')

        _api_config = {
            'type': 'openai-compatible',
            'base_url': base_url,
            'api_key': api_key,
            'model': model
        }
    elif api_type == 'openai':
        # Standard OpenAI
        api_key = os.environ.get('OPENAI_API_KEY')
        _api_config = {
            'type': 'openai',
            'base_url': 'https://api.openai.com/v1',
            'api_key': api_key,
            'model': 'gpt-4o-mini'
        }
    else:
        # Default to OpenAI
        api_key = os.environ.get('OPENAI_API_KEY')
        _api_config = {
            'type': 'openai',
            'base_url': 'https://api.openai.com/v1',
            'api_key': api_key,
            'model': 'gpt-4o-mini'
        }

    return _api_config

def _get_client():
    """Get or initialize the API client."""
    global _client
    if _client is None:
        config = _get_api_config()

        if not config['api_key']:
            raise ValueError('No API key found. Set LLM_API_KEY or OPENAI_API_KEY environment variable.')

        # Initialize OpenAI client (works with OpenAI-compatible APIs)
        _client = OpenAI(
            api_key=config['api_key'],
            base_url=config['base_url']
        )
    return _client

SYSTEM_PROMPT = """You are a helpful AI assistant for Q-Service360, an Enterprise Operations Platform.
You have deep knowledge of all features and workflows in the application.

KEY FEATURES & WORKFLOWS:

1. CONTACTS MANAGEMENT
   - Add new contacts: Go to CMC > Contacts, click "Add Contact", fill name/email/phone
   - Search contacts: Use the search box at the top of Contacts page
   - Import missing contacts: Click "Import Missing" button to auto-import from Chargers
   - Data completeness: View the "Data Completeness" card showing missing info
   - Edit/Delete: Click the contact row to edit details or delete

2. CHARGERS & CMC
   - View Charger Master: Go to CMC > Charger Master
   - Exclude chargers: Click the "Exclude from CMC" toggle on a charger row
   - Reason: Excluding removes inactive/deprecated chargers from CMC calculations
   - CMC Status shows: Active, Inactive, In-Setup, Discontinued
   - Charger exclusion is tracked and reversible

3. CMC DASHBOARD
   - Overview of all charger data with active count and metrics
   - Payment Summary Cards show total payments, pending, and overdue
   - Payment History with filtering and sorting
   - Edit payments: Click payment row to open edit modal with auto-calculations
   - Payment fields: Amount, Date, Status (Pending/Completed/Overdue)
   - Contract tracking integrated with charger data

4. PAYMENTS MANAGEMENT (CMC > Payments)
   - View all payments in a data table
   - Edit payment: Click a payment row to open the edit modal
   - Payment modal fields:
     * Amount (in USD)
     * Payment Date (date picker)
     * Status (Pending, Completed, Overdue)
     * Notes (optional)
   - Auto-calculation: Total, Balance fields auto-update
   - Save or Cancel: Modal has Save/Cancel buttons at bottom

5. TICKETS MANAGEMENT
   - Ticket Dashboard: Overview of open, in-progress, completed tickets
   - Raise Ticket: Create new ticket with title, description, assignee, priority
   - All Tickets: View all tickets with filtering and search
   - Edit Ticket: Click ticket to open editor for status, assignee, priority changes
   - Ticket Status: Open, In Progress, On Hold, Completed
   - Priority: Critical, High, Medium, Low

6. CONFIGURATION (Admin Only)
   - Go to Admin > Configuration
   - System settings for app behavior
   - Edit any setting by clicking it
   - Settings are saved immediately
   - Examples: App name, timezone, notification preferences

7. DASHBOARD
   - Main landing page showing key metrics
   - Quick stats: Active Chargers, Active CMC, Open Tickets, Active Projects
   - Navigation shortcuts to main features
   - Real-time data summary

8. NAVIGATION & PAGES
   - Sidebar on left with all sections collapsible
   - Top navigation bar with theme toggle, notifications, user menu
   - Collapse sidebar button (‹) for more screen space
   - Each section (CMC, Tickets, Admin) has sub-pages

COMMON TASKS:
- "How do I add a contact?" → Go to CMC > Contacts, click Add Contact
- "How do I exclude a charger?" → CMC > Charger Master, toggle Exclude on the charger row
- "Where do I edit payments?" → CMC > Payments, click the payment row
- "How do I create a ticket?" → Click Tickets > Raise Ticket, fill the form
- "Where is the admin panel?" → Click Admin in sidebar
- "How do I change settings?" → Admin > Configuration

BEST PRACTICES:
- Always import missing contacts before detailed analysis
- Review data completeness regularly
- Exclude deprecated chargers from CMC to keep metrics accurate
- Set realistic ticket priorities to manage workload
- Keep payment information current for accurate reporting
- Check dashboard regularly for key metrics

USER ROLES:
- Admin: Full access to all features and configuration
- User: Can view and manage tickets, contacts, and charger data

Remember: Be helpful, concise, and specific. If a user asks about a feature, explain where to find it and how to use it.
Reference button names, page names, and workflows specifically."""

def _load_faq():
    """Load FAQ from file."""
    try:
        faq_path = Path(__file__).parent.parent.parent / 'FAQ.md'
        if faq_path.exists():
            return faq_path.read_text(encoding='utf-8')
    except Exception:
        pass
    return None

def _search_faq(query):
    """Search FAQ for matching Q&A with scoring."""
    faq_content = _load_faq()
    if not faq_content:
        return None

    query_lower = query.lower()
    query_words = set(w.lower() for w in re.findall(r'\w+', query))
    lines = faq_content.split('\n')

    matches = []
    i = 0
    while i < len(lines):
        line = lines[i]
        # Look for Q&A sections
        if line.startswith('### Q:'):
            question = line.replace('### Q: ', '').strip()
            answer_lines = []
            i += 1
            # Collect answer lines
            while i < len(lines) and not lines[i].startswith('### Q:') and not lines[i].startswith('###'):
                if lines[i].startswith('**A:**'):
                    answer_lines.append(lines[i].replace('**A:**', '').strip())
                elif answer_lines and lines[i].strip() and not lines[i].startswith('---'):
                    answer_lines.append(lines[i].strip())
                i += 1

            # Score this Q&A based on keyword matches
            question_lower = question.lower()
            question_words = set(w.lower() for w in re.findall(r'\w+', question))

            # Count matching words
            match_score = len(query_words & question_words)

            # Exact phrase match gets high score
            if query_lower in question_lower:
                match_score += 10

            if match_score > 0:
                answer = ' '.join(answer_lines).strip()
                if answer:
                    matches.append((question, answer, match_score))
        else:
            i += 1

    # Sort by score and return top 3
    if matches:
        matches.sort(key=lambda x: x[2], reverse=True)
        return [(q, a) for q, a, _ in matches[:3]]

    return None

def _format_faq_response(matches):
    """Format FAQ matches as a response."""
    if not matches:
        return None

    response = "Found in FAQ:\n\n"
    for i, (question, answer) in enumerate(matches, 1):
        response += f"{i}. **Q: {question}**\n"
        response += f"   {answer}\n\n"

    return response.strip()

def get_response(message, context=None, username=None):
    """
    Get a chatbot response to a user message.

    Args:
        message: The user's question or message
        context: Optional context (current page name)
        username: Optional username for personalization

    Returns:
        A helpful response string
    """
    if not message or not message.strip():
        return "Please ask me a question about Q-Service360."

    try:
        # Try to use OpenAI API first
        if OpenAI:
            try:
                client = _get_client()
                config = _get_api_config()

                # Build context message if provided
                context_msg = ""
                if context:
                    context_msg = f"(User is currently on the {context} page) "
                if username:
                    context_msg = f"(Helping user '{username}') " + context_msg

                # Create a simple conversation without history
                user_msg = context_msg + message if context_msg else message

                response = client.chat.completions.create(
                    model=config['model'],
                    max_tokens=500,
                    messages=[
                        {
                            "role": "system",
                            "content": SYSTEM_PROMPT
                        },
                        {
                            "role": "user",
                            "content": user_msg
                        }
                    ]
                )

                # Extract the response text
                if response.choices and len(response.choices) > 0:
                    return response.choices[0].message.content
                else:
                    return "Sorry, I couldn't generate a response. Please try again."

            except Exception as api_error:
                # API failed, fallback to FAQ
                pass

        # Fallback to FAQ search
        faq_matches = _search_faq(message)
        if faq_matches:
            return _format_faq_response(faq_matches)

        return "I couldn't find an answer. Please check the FAQ or contact support."

    except Exception as e:
        error_msg = str(e)
        # Try FAQ as last resort
        faq_matches = _search_faq(message)
        if faq_matches:
            return _format_faq_response(faq_matches)

        return f"Sorry, I encountered an error. Please check the FAQ in the documentation."
