from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from services.chatbot_service import get_response

bp = Blueprint('chatbot', __name__, url_prefix='/api/chatbot')

@bp.post('')
@require_login
def chat():
    """Handle chatbot message."""
    try:
        data = request.get_json(force=True)
        message = data.get('message', '').strip()
        context = data.get('context')  # optional: current page

        if not message:
            return jsonify(error='Message is required'), 400

        # Get the response from the chatbot service
        username = session.get('username', '')
        response = get_response(message, context, username)

        return jsonify({
            'response': response,
            'success': True
        })

    except ValueError as e:
        # API key not configured
        return jsonify(
            error='Chatbot service not configured',
            details=str(e)
        ), 503
    except Exception as e:
        return jsonify(
            error='Chatbot error',
            details=str(e)[:100]
        ), 500
