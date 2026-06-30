"""
Tests for the Chatbot service and endpoints.
"""
import pytest
import os
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.chatbot_service import get_response


class TestChatbotService:
    """Test the chatbot service."""

    def test_chatbot_missing_api_key(self):
        """Test that missing API key falls back to FAQ search."""
        # Temporarily remove API key if it exists
        old_key = os.environ.pop('OPENAI_API_KEY', None)
        try:
            response = get_response("How do I add a contact?")
            # Should return FAQ result, not raise or error
            assert isinstance(response, str)
            assert len(response) > 0
            # Should either have FAQ content or fallback message
            assert "found in faq" in response.lower() or "couldn't find" in response.lower()
        finally:
            # Restore API key
            if old_key:
                os.environ['OPENAI_API_KEY'] = old_key

    def test_chatbot_empty_message(self):
        """Test that empty message returns appropriate response."""
        response = get_response("")
        assert response == "Please ask me a question about Q-Service360."

    def test_chatbot_whitespace_message(self):
        """Test that whitespace-only message returns appropriate response."""
        response = get_response("   ")
        assert response == "Please ask me a question about Q-Service360."

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_chatbot_simple_question(self):
        """Test chatbot with a simple question."""
        response = get_response("How do I add a contact?")
        assert isinstance(response, str)
        assert len(response) > 0
        assert len(response) <= 600  # Allowing some buffer
        # Check that response is about contacts
        assert 'contact' in response.lower() or 'cmc' in response.lower()

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_chatbot_with_context(self):
        """Test chatbot with page context."""
        response = get_response(
            "What can I do on this page?",
            context="cmc-payments"
        )
        assert isinstance(response, str)
        assert len(response) > 0
        # Should mention payments or CMC
        assert 'payment' in response.lower() or 'cmc' in response.lower()

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_chatbot_with_username(self):
        """Test chatbot with username context."""
        response = get_response(
            "Hello",
            username="testuser"
        )
        assert isinstance(response, str)
        assert len(response) > 0


class TestChatbotEndpoint:
    """Test the chatbot API endpoint (requires Flask app)."""

    def setup_method(self):
        """Set up test client."""
        # Import here to avoid issues if OPENAI_API_KEY not set
        from app import create_app
        self.app = create_app()
        self.client = self.app.test_client()
        self.app.config['TESTING'] = True

    def test_endpoint_requires_login(self):
        """Test that endpoint requires authentication."""
        response = self.client.post('/api/chatbot',
                                    json={'message': 'Hello'})
        assert response.status_code == 401

    def test_endpoint_empty_message(self):
        """Test endpoint with empty message."""
        # This would require a logged-in session
        # Skipping for now as it requires session setup
        pass

    def test_endpoint_response_structure(self):
        """Test endpoint response structure."""
        # This would require a logged-in session
        # Skipping for now as it requires session setup
        pass


class TestChatbotKnowledgeBase:
    """Test that chatbot has correct knowledge about features."""

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_knows_contacts_feature(self):
        """Test chatbot knowledge about Contacts."""
        response = get_response("How do I manage contacts?")
        assert isinstance(response, str)
        assert len(response) > 0

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_knows_chargers_feature(self):
        """Test chatbot knowledge about Chargers."""
        response = get_response("What is charger exclusion?")
        assert isinstance(response, str)
        assert len(response) > 0

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_knows_tickets_feature(self):
        """Test chatbot knowledge about Tickets."""
        response = get_response("How do I create a ticket?")
        assert isinstance(response, str)
        assert len(response) > 0

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_knows_cmc_dashboard(self):
        """Test chatbot knowledge about CMC Dashboard."""
        response = get_response("What is the CMC Dashboard?")
        assert isinstance(response, str)
        assert len(response) > 0

    @pytest.mark.skipif(
        'OPENAI_API_KEY' not in os.environ,
        reason="OPENAI_API_KEY not set"
    )
    def test_knows_payments(self):
        """Test chatbot knowledge about Payments."""
        response = get_response("How do I edit a payment?")
        assert isinstance(response, str)
        assert len(response) > 0


if __name__ == '__main__':
    # Run with: python -m pytest backend/tests/test_chatbot.py -v
    pytest.main([__file__, '-v'])
